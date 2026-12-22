-- Phase 26: tenant-scoped restaurant profile, opening hours and availability.
alter table public.restaurants
  add column if not exists description text not null default '',
  add column if not exists phone text not null default '',
  add column if not exists address text not null default '',
  add column if not exists opening_hours jsonb not null default '{"mon":{"open":"09:00","close":"21:00","closed":false},"tue":{"open":"09:00","close":"21:00","closed":false},"wed":{"open":"09:00","close":"21:00","closed":false},"thu":{"open":"09:00","close":"21:00","closed":false},"fri":{"open":"09:00","close":"21:00","closed":false},"sat":{"open":"09:00","close":"21:00","closed":false},"sun":{"open":"09:00","close":"21:00","closed":false}}'::jsonb,
  add column if not exists is_accepting_orders boolean not null default true;

alter table public.restaurants
  add constraint restaurants_description_length check (char_length(description) <= 1000),
  add constraint restaurants_phone_length check (char_length(phone) <= 40),
  add constraint restaurants_address_length check (char_length(address) <= 300);

comment on column public.restaurants.is_accepting_orders is 'Owner-controlled ordering availability; does not affect existing orders.';
comment on column public.restaurants.opening_hours is 'Restaurant-local weekly schedule; keys mon..sun with open, close and closed.';

-- Enforce the owner availability switch inside PostgreSQL, including service-role RPCs.
create or replace function public.enforce_restaurant_accepting_orders()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not exists (select 1 from public.restaurants r where r.id = new.restaurant_id and r.is_accepting_orders = true) then
    raise exception 'Restaurant is not accepting new orders' using errcode = '55000';
  end if;
  return new;
end;
$$;
revoke all on function public.enforce_restaurant_accepting_orders() from public, anon, authenticated;
drop trigger if exists orders_require_restaurant_open on public.orders;
create trigger orders_require_restaurant_open before insert on public.orders
for each row execute function public.enforce_restaurant_accepting_orders();

-- Table creation is an audited, role-checked RPC because direct tenant writes are revoked.
create or replace function public.create_owner_restaurant_table(
  p_restaurant_id uuid, p_table_code text, p_display_name text, p_capacity integer
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_table public.restaurant_tables%rowtype;
begin
  if not exists (select 1 from public.restaurant_memberships m where m.restaurant_id = p_restaurant_id
    and m.user_id = auth.uid() and m.is_active = true and m.role = 'owner') then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  if p_table_code !~ '^[A-Z0-9_-]{1,20}$' or length(trim(p_display_name)) not between 1 and 60
    or p_capacity not between 1 and 30 then raise exception 'Invalid table' using errcode = '22023'; end if;
  insert into public.restaurant_tables(restaurant_id,table_code,display_name,capacity)
  values(p_restaurant_id,p_table_code,trim(p_display_name),p_capacity) returning * into v_table;
  insert into public.audit_logs(restaurant_id,actor_user_id,action,target_type,target_id,metadata)
  values(p_restaurant_id,auth.uid(),'restaurant_table_created','restaurant_table',v_table.id,
    jsonb_build_object('table_code',v_table.table_code,'capacity',v_table.capacity));
  return jsonb_build_object('id',v_table.id,'table_code',v_table.table_code,'display_name',v_table.display_name,
    'capacity',v_table.capacity,'state',v_table.state);
end;
$$;
revoke all on function public.create_owner_restaurant_table(uuid,text,text,integer) from public, anon;
grant execute on function public.create_owner_restaurant_table(uuid,text,text,integer) to authenticated;

-- Owner profile writes use a narrow allowlisted RPC; direct table UPDATE stays revoked.
create or replace function public.update_owner_restaurant_settings(p_restaurant_id uuid, p_settings jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_result jsonb;
begin
  if not exists (select 1 from public.restaurant_memberships m where m.restaurant_id = p_restaurant_id
    and m.user_id = auth.uid() and m.is_active = true and m.role = 'owner') then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  if p_settings is null or jsonb_typeof(p_settings) <> 'object' or p_settings = '{}'::jsonb
    or exists (select 1 from jsonb_object_keys(p_settings) k where k not in
      ('name','description','phone','address','logo_url','cover_url','primary_color','secondary_color','timezone','opening_hours','is_accepting_orders')) then
    raise exception 'Invalid settings' using errcode = '22023';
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
    raise exception 'Invalid settings values' using errcode = '22023';
  end if;
  if p_settings ? 'opening_hours' and (
    jsonb_typeof(p_settings->'opening_hours') <> 'object'
    or (select count(*) from jsonb_object_keys(p_settings->'opening_hours')) <> 7
    or exists (select 1 from jsonb_each(p_settings->'opening_hours') d where d.key not in ('mon','tue','wed','thu','fri','sat','sun')
      or jsonb_typeof(d.value) <> 'object' or jsonb_typeof(d.value->'closed') <> 'boolean'
      or coalesce(d.value->>'open','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      or coalesce(d.value->>'close','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
  ) then raise exception 'Invalid opening hours' using errcode = '22023'; end if;

  update public.restaurants set
    name = case when p_settings ? 'name' then trim(p_settings->>'name') else name end,
    description = case when p_settings ? 'description' then p_settings->>'description' else description end,
    phone = case when p_settings ? 'phone' then p_settings->>'phone' else phone end,
    address = case when p_settings ? 'address' then p_settings->>'address' else address end,
    logo_url = case when p_settings ? 'logo_url' then p_settings->>'logo_url' else logo_url end,
    cover_url = case when p_settings ? 'cover_url' then p_settings->>'cover_url' else cover_url end,
    primary_color = case when p_settings ? 'primary_color' then p_settings->>'primary_color' else primary_color end,
    secondary_color = case when p_settings ? 'secondary_color' then p_settings->>'secondary_color' else secondary_color end,
    timezone = case when p_settings ? 'timezone' then p_settings->>'timezone' else timezone end,
    opening_hours = case when p_settings ? 'opening_hours' then p_settings->'opening_hours' else opening_hours end,
    is_accepting_orders = case when p_settings ? 'is_accepting_orders' then (p_settings->>'is_accepting_orders')::boolean else is_accepting_orders end
  where id = p_restaurant_id;
  select to_jsonb(r) into v_result from public.restaurants r where r.id = p_restaurant_id;
  insert into public.audit_logs(restaurant_id,actor_user_id,action,target_type,target_id,metadata)
  values(p_restaurant_id,auth.uid(),'restaurant_settings_updated','restaurant',p_restaurant_id,
    jsonb_build_object('updated_fields',(select jsonb_agg(k) from jsonb_object_keys(p_settings) k)));
  return v_result;
end;
$$;
revoke all on function public.update_owner_restaurant_settings(uuid,jsonb) from public, anon;
grant execute on function public.update_owner_restaurant_settings(uuid,jsonb) to authenticated;
