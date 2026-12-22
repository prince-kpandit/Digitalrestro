-- Phase 39: tenant-safe table reservations with serialized table allocation.
create table public.table_reservations (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  table_id uuid not null,
  customer_name text not null check (length(trim(customer_name)) between 2 and 100),
  customer_email text not null check (length(customer_email) <= 254),
  guest_count integer not null check (guest_count between 1 and 30),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  note text,
  status text not null default 'pending' check (status in ('pending','confirmed','rejected','cancelled','completed')),
  confirmation_code text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (table_id, restaurant_id) references public.restaurant_tables(id, restaurant_id),
  check (ends_at > starts_at),
  check (note is null or length(note) <= 500),
  check (customer_email ~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$')
);
create index table_reservations_tenant_start_idx on public.table_reservations(restaurant_id, starts_at desc);
create index table_reservations_table_overlap_idx on public.table_reservations(table_id, starts_at, ends_at)
  where status in ('pending','confirmed');
alter table public.table_reservations enable row level security;
revoke all on public.table_reservations from public, anon, authenticated;
grant select on public.table_reservations to authenticated;
create policy "owner and manager read tenant reservations" on public.table_reservations
  for select to authenticated using (exists (
    select 1 from public.restaurant_memberships m
    where m.restaurant_id = table_reservations.restaurant_id and m.user_id = auth.uid()
      and m.is_active and m.role in ('owner','manager','staff')
  ));

create or replace function public.create_public_table_reservation(
  p_slug text, p_starts_at timestamptz, p_guest_count integer,
  p_customer_name text, p_customer_email text, p_note text default null
) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare
  v_restaurant public.restaurants%rowtype;
  v_table_id uuid;
  v_reservation public.table_reservations%rowtype;
  v_code text;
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
  if p_starts_at < now() + interval '30 minutes' or p_starts_at > now() + interval '90 days' then
    raise exception 'reservation time must be 30 minutes to 90 days in the future';
  end if;
  -- Serialize allocation per restaurant and local reservation date, preventing concurrent double-booking.
  perform pg_advisory_xact_lock(hashtextextended(v_restaurant.id::text || ':' || (p_starts_at at time zone v_restaurant.timezone)::date::text, 0));
  select t.id into v_table_id
  from public.restaurant_tables t
  where t.restaurant_id=v_restaurant.id and t.capacity >= p_guest_count
    and not exists (
      select 1 from public.table_reservations r
      where r.table_id=t.id and r.status in ('pending','confirmed')
        and tstzrange(r.starts_at, r.ends_at, '[)') && tstzrange(p_starts_at, p_starts_at + interval '2 hours', '[)')
    )
  order by t.capacity, t.table_code
  limit 1 for update skip locked;
  if v_table_id is null then raise exception 'no table available for selected time'; end if;
  v_code := upper(substr(encode(gen_random_bytes(5),'hex'),1,10));
  insert into public.table_reservations(restaurant_id,table_id,customer_name,customer_email,guest_count,starts_at,ends_at,note,confirmation_code)
  values(v_restaurant.id,v_table_id,trim(p_customer_name),lower(trim(p_customer_email)),p_guest_count,p_starts_at,p_starts_at+interval '2 hours',nullif(trim(coalesce(p_note,'')),''),v_code)
  returning * into v_reservation;
  insert into public.notification_outbox(restaurant_id,event_type,dedupe_key,payload)
  values(v_restaurant.id,'reservation_status','reservation:'||v_reservation.id::text||':pending',
    jsonb_build_object('reservation_id',v_reservation.id,'reservation_status','pending'))
  on conflict(restaurant_id,dedupe_key) do nothing;
  return jsonb_build_object('id',v_reservation.id,'confirmation_code',v_code,'status',v_reservation.status,'starts_at',v_reservation.starts_at,'ends_at',v_reservation.ends_at);
end $$;
revoke all on function public.create_public_table_reservation(text,timestamptz,integer,text,text,text) from public,anon,authenticated;
grant execute on function public.create_public_table_reservation(text,timestamptz,integer,text,text,text) to service_role;

create or replace function public.update_table_reservation_status(p_reservation_id uuid, p_status text)
returns boolean language plpgsql security definer set search_path=public,pg_temp as $$
declare v_restaurant_id uuid; v_res public.table_reservations%rowtype;
begin
  if auth.uid() is null then raise exception 'authentication required' using errcode='42501'; end if;
  if p_status is null or p_status not in ('confirmed','rejected','cancelled','completed') then raise exception 'invalid reservation status'; end if;
  select * into v_res from public.table_reservations where id=p_reservation_id for update;
  if not found then return false; end if;
  v_restaurant_id := v_res.restaurant_id;
  if not exists(select 1 from public.restaurant_memberships m where m.restaurant_id=v_restaurant_id and m.user_id=auth.uid() and m.is_active and m.role in ('owner','manager')) then
    raise exception 'owner or manager required' using errcode='42501';
  end if;
  if v_res.status in ('rejected','cancelled','completed') then raise exception 'reservation is already closed'; end if;
  if (v_res.status='pending' and p_status not in ('confirmed','rejected','cancelled'))
     or (v_res.status='confirmed' and p_status not in ('cancelled','completed')) then
    raise exception 'invalid reservation status transition';
  end if;
  if p_status='confirmed' and v_res.status='pending' then
    if exists(select 1 from public.table_reservations r where r.table_id=v_res.table_id and r.id<>v_res.id and r.status='confirmed' and tstzrange(r.starts_at,r.ends_at,'[)') && tstzrange(v_res.starts_at,v_res.ends_at,'[)')) then
      raise exception 'table is no longer available';
    end if;
  end if;
  update public.table_reservations set status=p_status,updated_at=now() where id=p_reservation_id;
  insert into public.notification_outbox(restaurant_id,event_type,dedupe_key,payload)
  values(v_restaurant_id,'reservation_status','reservation:'||p_reservation_id::text||':'||p_status,
    jsonb_build_object('reservation_id',p_reservation_id,'reservation_status',p_status))
  on conflict(restaurant_id,dedupe_key) do nothing;
  return true;
end $$;
revoke all on function public.update_table_reservation_status(uuid,text) from public,anon;
grant execute on function public.update_table_reservation_status(uuid,text) to authenticated;

-- Extend the email outbox event allow-list.
alter table public.notification_outbox drop constraint if exists notification_outbox_event_type_check;
alter table public.notification_outbox add constraint notification_outbox_event_type_check
  check (event_type in ('order_status','low_stock','daily_report','marketing_campaign','reservation_status'));
comment on table public.table_reservations is 'Restaurant table reservations; pending and confirmed rows reserve a table for a two-hour window.';
