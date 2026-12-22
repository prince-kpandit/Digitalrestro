-- Phase 40: configurable reservation duration, opening-hour enforcement,
-- public availability slots, and no-show tracking.
alter table public.restaurants
  add column if not exists reservation_duration_minutes integer not null default 120
  check (reservation_duration_minutes between 30 and 240);

alter table public.table_reservations
  drop constraint if exists table_reservations_status_check;
alter table public.table_reservations
  add constraint table_reservations_status_check
  check (status in ('pending','confirmed','rejected','cancelled','completed','no_show'));

comment on column public.restaurants.reservation_duration_minutes is
  'Default table reservation duration in minutes; configurable from 30 to 240.';

-- Return only slots that fit the restaurant's local opening hours and have a
-- table with enough capacity. Slots are offered every 30 minutes.
create or replace function public.get_public_reservation_availability(
  p_slug text, p_local_date date, p_guest_count integer
) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare
  v_restaurant public.restaurants%rowtype;
  v_day_key text;
  v_day jsonb;
  v_open time;
  v_close time;
  v_duration integer;
  v_slots jsonb;
  v_start timestamptz;
  v_end timestamptz;
  v_time time;
begin
  if coalesce(auth.role(),'') <> 'service_role' then
    raise exception 'service role required' using errcode='42501';
  end if;
  if p_slug is null or p_slug !~ '^[a-z0-9-]{1,80}$'
     or p_local_date is null or p_guest_count is null or p_guest_count not between 1 and 30 then
    raise exception 'invalid availability request' using errcode='22023';
  end if;
  select * into v_restaurant from public.restaurants where slug=p_slug;
  if not found then raise exception 'restaurant unavailable'; end if;
  if p_local_date < (now() at time zone v_restaurant.timezone)::date
     or p_local_date > (now() at time zone v_restaurant.timezone)::date + 90 then
    raise exception 'date must be within the next 90 days' using errcode='22023';
  end if;
  v_day_key := lower(to_char(p_local_date, 'dy'));
  v_day := v_restaurant.opening_hours -> v_day_key;
  if v_day is null or coalesce((v_day->>'closed')::boolean,true) then
    return jsonb_build_object('date',p_local_date,'timezone',v_restaurant.timezone,'duration_minutes',v_restaurant.reservation_duration_minutes,'slots','[]'::jsonb);
  end if;
  v_open := (v_day->>'open')::time;
  v_close := (v_day->>'close')::time;
  v_duration := v_restaurant.reservation_duration_minutes;
  if v_open is null or v_close is null or v_close <= v_open then
    return jsonb_build_object('date',p_local_date,'timezone',v_restaurant.timezone,'duration_minutes',v_duration,'slots','[]'::jsonb);
  end if;
  select coalesce(jsonb_agg(to_jsonb(s.slot_start) order by s.slot_start),'[]'::jsonb)
    into v_slots
  from (
    select g.slot_time at time zone v_restaurant.timezone as slot_start
    from generate_series(p_local_date + v_open, p_local_date + v_close - make_interval(mins => v_duration), interval '30 minutes') g(slot_time)
  ) s
  where s.slot_start >= now() + interval '30 minutes'
    and exists (
      select 1 from public.restaurant_tables t
      where t.restaurant_id=v_restaurant.id and t.capacity >= p_guest_count
        and not exists (
          select 1 from public.table_reservations r
          where r.table_id=t.id and r.status in ('pending','confirmed')
            and tstzrange(r.starts_at,r.ends_at,'[)') &&
                tstzrange(s.slot_start,s.slot_start + make_interval(mins => v_duration),'[)')
        )
    );
  return jsonb_build_object('date',p_local_date,'timezone',v_restaurant.timezone,'duration_minutes',v_duration,'slots',v_slots);
end $$;
revoke all on function public.get_public_reservation_availability(text,date,integer) from public,anon,authenticated;
grant execute on function public.get_public_reservation_availability(text,date,integer) to service_role;

-- Replace the Phase 39 allocator so duration and opening hours are enforced
-- again inside the transaction, not trusted from the browser.
create or replace function public.create_public_table_reservation(
  p_slug text, p_starts_at timestamptz, p_guest_count integer,
  p_customer_name text, p_customer_email text, p_note text default null
) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare
  v_restaurant public.restaurants%rowtype;
  v_table_id uuid;
  v_reservation public.table_reservations%rowtype;
  v_code text;
  v_duration integer;
  v_local_start timestamp;
  v_day jsonb;
  v_day_key text;
  v_open time;
  v_close time;
begin
  if coalesce(auth.role(),'') <> 'service_role' then raise exception 'service role required' using errcode='42501'; end if;
  if p_slug is null or p_slug !~ '^[a-z0-9-]{1,80}$' or p_starts_at is null
     or p_guest_count is null or p_guest_count not between 1 and 30
     or length(trim(coalesce(p_customer_name,''))) not between 2 and 100
     or p_customer_email is null or length(coalesce(p_customer_email,'')) > 254
     or p_customer_email !~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$'
     or length(coalesce(p_note,'')) > 500 then raise exception 'invalid reservation details'; end if;
  select * into v_restaurant from public.restaurants where slug=p_slug;
  if not found then raise exception 'restaurant unavailable'; end if;
  v_duration := v_restaurant.reservation_duration_minutes;
  if p_starts_at < now() + interval '30 minutes' or p_starts_at > now() + interval '90 days' then
    raise exception 'reservation time must be 30 minutes to 90 days in the future';
  end if;
  v_local_start := p_starts_at at time zone v_restaurant.timezone;
  v_day_key := lower(to_char(v_local_start::date,'dy'));
  v_day := v_restaurant.opening_hours -> v_day_key;
  if v_day is null or coalesce((v_day->>'closed')::boolean,true) then
    raise exception 'restaurant is closed on the selected date';
  end if;
  v_open := (v_day->>'open')::time;
  v_close := (v_day->>'close')::time;
  if v_open is null or v_close is null or v_close <= v_open
     or v_local_start::time < v_open
     or (v_local_start + make_interval(mins => v_duration))::time > v_close
     or (v_local_start + make_interval(mins => v_duration))::date <> v_local_start::date then
    raise exception 'reservation must fit within restaurant opening hours';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_restaurant.id::text || ':' || v_local_start::date::text, 0));
  select t.id into v_table_id
  from public.restaurant_tables t
  where t.restaurant_id=v_restaurant.id and t.capacity >= p_guest_count
    and not exists (
      select 1 from public.table_reservations r
      where r.table_id=t.id and r.status in ('pending','confirmed')
        and tstzrange(r.starts_at,r.ends_at,'[)') &&
            tstzrange(p_starts_at,p_starts_at + make_interval(mins => v_duration),'[)')
    )
  order by t.capacity,t.table_code
  limit 1 for update skip locked;
  if v_table_id is null then raise exception 'no table available for selected time'; end if;
  v_code := upper(substr(encode(gen_random_bytes(5),'hex'),1,10));
  insert into public.table_reservations(restaurant_id,table_id,customer_name,customer_email,guest_count,starts_at,ends_at,note,confirmation_code)
  values(v_restaurant.id,v_table_id,trim(p_customer_name),lower(trim(p_customer_email)),p_guest_count,p_starts_at,
    p_starts_at + make_interval(mins => v_duration),nullif(trim(coalesce(p_note,'')),''),v_code)
  returning * into v_reservation;
  insert into public.notification_outbox(restaurant_id,event_type,dedupe_key,payload)
  values(v_restaurant.id,'reservation_status','reservation:'||v_reservation.id::text||':pending',
    jsonb_build_object('reservation_id',v_reservation.id,'reservation_status','pending'))
  on conflict(restaurant_id,dedupe_key) do nothing;
  return jsonb_build_object('id',v_reservation.id,'confirmation_code',v_code,'status',v_reservation.status,
    'starts_at',v_reservation.starts_at,'ends_at',v_reservation.ends_at);
end $$;
revoke all on function public.create_public_table_reservation(text,timestamptz,integer,text,text,text) from public,anon,authenticated;
grant execute on function public.create_public_table_reservation(text,timestamptz,integer,text,text,text) to service_role;

create or replace function public.update_table_reservation_status(p_reservation_id uuid, p_status text)
returns boolean language plpgsql security definer set search_path=public,pg_temp as $$
declare v_restaurant_id uuid; v_res public.table_reservations%rowtype;
begin
  if auth.uid() is null then raise exception 'authentication required' using errcode='42501'; end if;
  if p_status is null or p_status not in ('confirmed','rejected','cancelled','completed','no_show') then raise exception 'invalid reservation status'; end if;
  select * into v_res from public.table_reservations where id=p_reservation_id for update;
  if not found then return false; end if;
  v_restaurant_id := v_res.restaurant_id;
  if not exists(select 1 from public.restaurant_memberships m where m.restaurant_id=v_restaurant_id and m.user_id=auth.uid() and m.is_active and m.role in ('owner','manager')) then
    raise exception 'owner or manager required' using errcode='42501';
  end if;
  if v_res.status in ('rejected','cancelled','completed','no_show') then raise exception 'reservation is already closed'; end if;
  if (v_res.status='pending' and p_status not in ('confirmed','rejected','cancelled','no_show'))
     or (v_res.status='confirmed' and p_status not in ('cancelled','completed','no_show')) then
    raise exception 'invalid reservation status transition';
  end if;
  if p_status='confirmed' and v_res.status='pending' then
    if exists(select 1 from public.table_reservations r where r.table_id=v_res.table_id and r.id<>v_res.id and r.status='confirmed' and tstzrange(r.starts_at,r.ends_at,'[)') && tstzrange(v_res.starts_at,v_res.ends_at,'[)')) then
      raise exception 'table is no longer available';
    end if;
  end if;
  if p_status='no_show' and v_res.ends_at > now() then raise exception 'cannot mark a future reservation as no-show'; end if;
  update public.table_reservations set status=p_status,updated_at=now() where id=p_reservation_id;
  insert into public.notification_outbox(restaurant_id,event_type,dedupe_key,payload)
  values(v_restaurant_id,'reservation_status','reservation:'||p_reservation_id::text||':'||p_status,
    jsonb_build_object('reservation_id',p_reservation_id,'reservation_status',p_status))
  on conflict(restaurant_id,dedupe_key) do nothing;
  return true;
end $$;
revoke all on function public.update_table_reservation_status(uuid,text) from public,anon;
grant execute on function public.update_table_reservation_status(uuid,text) to authenticated;

-- Extend the existing owner-only settings RPC without granting direct table writes.
create or replace function public.update_owner_restaurant_settings(p_restaurant_id uuid, p_settings jsonb)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_result jsonb;
begin
  if not exists (select 1 from public.restaurant_memberships m where m.restaurant_id=p_restaurant_id
    and m.user_id=auth.uid() and m.is_active and m.role='owner') then
    raise exception 'Forbidden' using errcode='42501';
  end if;
  if p_settings is null or jsonb_typeof(p_settings)<>'object' or p_settings='{}'::jsonb
    or exists(select 1 from jsonb_object_keys(p_settings) k where k not in
      ('name','description','phone','address','logo_url','cover_url','primary_color','secondary_color','timezone','opening_hours','is_accepting_orders','reservation_duration_minutes')) then
    raise exception 'Invalid settings' using errcode='22023';
  end if;
  if p_settings ? 'reservation_duration_minutes' and
     (jsonb_typeof(p_settings->'reservation_duration_minutes')<>'number' or
      (p_settings->>'reservation_duration_minutes')::integer not between 30 and 240 or
      (p_settings->>'reservation_duration_minutes')::numeric <> (p_settings->>'reservation_duration_minutes')::integer) then
    raise exception 'Reservation duration must be a whole number from 30 to 240 minutes' using errcode='22023';
  end if;
  if (p_settings ? 'name' and (jsonb_typeof(p_settings->'name') <> 'string' or length(trim(p_settings->>'name')) not between 1 and 120))
    or (p_settings ? 'description' and (jsonb_typeof(p_settings->'description') <> 'string' or length(p_settings->>'description') > 1000))
    or (p_settings ? 'phone' and (jsonb_typeof(p_settings->'phone') <> 'string' or length(p_settings->>'phone') > 40))
    or (p_settings ? 'address' and (jsonb_typeof(p_settings->'address') <> 'string' or length(p_settings->>'address') > 300))
    or (p_settings ? 'timezone' and (jsonb_typeof(p_settings->'timezone') <> 'string' or length(p_settings->>'timezone') > 80))
    or (p_settings ? 'logo_url' and (jsonb_typeof(p_settings->'logo_url') not in ('string','null') or length(coalesce(p_settings->>'logo_url','')) > 2048))
    or (p_settings ? 'cover_url' and (jsonb_typeof(p_settings->'cover_url') not in ('string','null') or length(coalesce(p_settings->>'cover_url','')) > 2048))
    or (p_settings ? 'primary_color' and (p_settings->>'primary_color') !~ '^#[0-9A-Fa-f]{6}$')
    or (p_settings ? 'secondary_color' and (p_settings->>'secondary_color') !~ '^#[0-9A-Fa-f]{6}$')
    or (p_settings ? 'is_accepting_orders' and jsonb_typeof(p_settings->'is_accepting_orders') <> 'boolean') then
    raise exception 'Invalid settings values' using errcode='22023';
  end if;
  if p_settings ? 'opening_hours' and (
    jsonb_typeof(p_settings->'opening_hours')<>'object'
    or (select count(*) from jsonb_object_keys(p_settings->'opening_hours'))<>7
    or exists(select 1 from jsonb_each(p_settings->'opening_hours') d where d.key not in ('mon','tue','wed','thu','fri','sat','sun')
      or jsonb_typeof(d.value)<>'object' or jsonb_typeof(d.value->'closed')<>'boolean'
      or coalesce(d.value->>'open','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      or coalesce(d.value->>'close','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
  ) then raise exception 'Invalid opening hours' using errcode='22023'; end if;
  update public.restaurants set
    name=case when p_settings ? 'name' then trim(p_settings->>'name') else name end,
    description=case when p_settings ? 'description' then p_settings->>'description' else description end,
    phone=case when p_settings ? 'phone' then p_settings->>'phone' else phone end,
    address=case when p_settings ? 'address' then p_settings->>'address' else address end,
    logo_url=case when p_settings ? 'logo_url' then p_settings->>'logo_url' else logo_url end,
    cover_url=case when p_settings ? 'cover_url' then p_settings->>'cover_url' else cover_url end,
    primary_color=case when p_settings ? 'primary_color' then p_settings->>'primary_color' else primary_color end,
    secondary_color=case when p_settings ? 'secondary_color' then p_settings->>'secondary_color' else secondary_color end,
    timezone=case when p_settings ? 'timezone' then p_settings->>'timezone' else timezone end,
    opening_hours=case when p_settings ? 'opening_hours' then p_settings->'opening_hours' else opening_hours end,
    is_accepting_orders=case when p_settings ? 'is_accepting_orders' then (p_settings->>'is_accepting_orders')::boolean else is_accepting_orders end,
    reservation_duration_minutes=case when p_settings ? 'reservation_duration_minutes' then (p_settings->>'reservation_duration_minutes')::integer else reservation_duration_minutes end
  where id=p_restaurant_id;
  select to_jsonb(r) into v_result from public.restaurants r where r.id=p_restaurant_id;
  insert into public.audit_logs(restaurant_id,actor_user_id,action,target_type,target_id,metadata)
  values(p_restaurant_id,auth.uid(),'restaurant_settings_updated','restaurant',p_restaurant_id,
    jsonb_build_object('updated_fields',(select jsonb_agg(k) from jsonb_object_keys(p_settings) k)));
  return v_result;
end $$;
revoke all on function public.update_owner_restaurant_settings(uuid,jsonb) from public,anon;
grant execute on function public.update_owner_restaurant_settings(uuid,jsonb) to authenticated;
