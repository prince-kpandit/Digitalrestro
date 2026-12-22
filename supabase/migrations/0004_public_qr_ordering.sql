-- Public QR ordering: public access is limited to a random per-table bearer token.
-- No anonymous table/menu/order table policies are added.
create extension if not exists pgcrypto;

alter table public.restaurant_tables
  add column if not exists public_qr_token text;

alter table public.orders add column if not exists customer_note text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'orders_customer_note_length_check') then
    alter table public.orders add constraint orders_customer_note_length_check
      check (customer_note is null or length(customer_note) <= 500);
  end if;
end $$;

update public.restaurant_tables
set public_qr_token = encode(gen_random_bytes(24), 'hex')
where public_qr_token is null;

alter table public.restaurant_tables
  alter column public_qr_token set not null;
create unique index if not exists restaurant_tables_public_qr_token_uidx
  on public.restaurant_tables(public_qr_token);

-- The public menu function returns only fields intended for customers.
create or replace function public.get_public_qr_menu(p_slug text, p_qr_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_restaurant public.restaurants%rowtype;
  v_table public.restaurant_tables%rowtype;
  v_categories jsonb;
begin
  if p_slug is null or length(p_slug) not between 1 and 80
     or p_qr_token is null or length(p_qr_token) <> 48 then
    raise exception 'Invalid QR code' using errcode = '22023';
  end if;

  select r.* into v_restaurant
  from public.restaurants r
  join public.restaurant_tables t on t.restaurant_id = r.id
  where r.slug = lower(p_slug) and t.public_qr_token = p_qr_token;

  if not found then
    raise exception 'Invalid QR code' using errcode = 'P0002';
  end if;

  select * into v_table from public.restaurant_tables
  where restaurant_id = v_restaurant.id and public_qr_token = p_qr_token;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id,
    'name', c.name,
    'sort_order', c.sort_order,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', i.id,
        'name', i.name,
        'description', i.description,
        'image_url', i.image_url,
        'price_minor', i.price_minor,
        'currency', i.currency
      ) order by i.name)
      from public.menu_items i
      where i.restaurant_id = v_restaurant.id
        and i.category_id = c.id and i.is_available = true
    ), '[]'::jsonb)
  ) order by c.sort_order, c.name), '[]'::jsonb)
  into v_categories
  from public.menu_categories c
  where c.restaurant_id = v_restaurant.id and c.is_active = true;

  return jsonb_build_object(
    'restaurant', jsonb_build_object(
      'name', v_restaurant.name,
      'slug', v_restaurant.slug,
      'logo_url', v_restaurant.logo_url,
      'primary_color', v_restaurant.primary_color,
      'currency', 'NPR'
    ),
    'table', jsonb_build_object('id', v_table.id, 'name', v_table.display_name, 'code', v_table.table_code),
    'categories', v_categories
  );
end;
$$;

-- Creates a guest order atomically. Prices and names are always read from DB,
-- never accepted from the browser. A QR token is a bearer secret: rotate it if copied.
create or replace function public.create_public_qr_order(
  p_slug text,
  p_qr_token text,
  p_idempotency_key text,
  p_items jsonb,
  p_customer_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_restaurant public.restaurants%rowtype;
  v_table public.restaurant_tables%rowtype;
  v_session_id uuid;
  v_order_id uuid;
  v_subtotal bigint := 0;
  v_count integer;
  v_row record;
  v_existing public.orders%rowtype;
begin
  if p_slug is null or length(p_slug) not between 1 and 80
     or p_qr_token is null or length(p_qr_token) <> 48
     or p_idempotency_key is null or length(p_idempotency_key) not between 16 and 100
     or p_idempotency_key !~ '^[A-Za-z0-9_-]+$'
     or p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 30 then
    raise exception 'Invalid order request' using errcode = '22023';
  end if;

  if p_customer_note is not null and length(p_customer_note) > 500 then
    raise exception 'Customer note is too long' using errcode = '22023';
  end if;

  select r.* into v_restaurant
  from public.restaurants r
  join public.restaurant_tables t on t.restaurant_id = r.id
  where r.slug = lower(p_slug) and t.public_qr_token = p_qr_token;
  if not found then raise exception 'Invalid QR code' using errcode = 'P0002'; end if;

  select * into v_table from public.restaurant_tables
  where restaurant_id = v_restaurant.id and public_qr_token = p_qr_token
  for update;

  -- Idempotent retry: return the original order, never create a duplicate.
  select * into v_existing from public.orders
  where restaurant_id = v_restaurant.id and idempotency_key = p_idempotency_key;
  if found then
    return jsonb_build_object('order_id', v_existing.id, 'state', v_existing.state,
      'total_minor', v_existing.total_minor, 'currency', v_existing.currency, 'duplicate', true);
  end if;

  -- Reject malformed item payloads and duplicate item IDs to keep pricing deterministic.
  if exists (
    select 1 from jsonb_array_elements(p_items) e
    where jsonb_typeof(e) <> 'object'
       or coalesce(e->>'menu_item_id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or coalesce(e->>'quantity','') !~ '^[0-9]{1,2}$'
       or (e->>'quantity')::integer not between 1 and 20
  ) then
    raise exception 'Invalid order items' using errcode = '22023';
  end if;

  if (select count(*) from jsonb_array_elements(p_items)) <>
     (select count(distinct e->>'menu_item_id') from jsonb_array_elements(p_items) e) then
    raise exception 'Duplicate menu item' using errcode = '22023';
  end if;

  select count(*) into v_count
  from jsonb_array_elements(p_items) e
  join public.menu_items i on i.id = (e->>'menu_item_id')::uuid
    and i.restaurant_id = v_restaurant.id and i.is_available = true;
  if v_count <> jsonb_array_length(p_items) then
    raise exception 'One or more menu items are unavailable' using errcode = '22023';
  end if;

  select coalesce(sum(i.price_minor * (e->>'quantity')::integer),0)
    into v_subtotal
  from jsonb_array_elements(p_items) e
  join public.menu_items i on i.id = (e->>'menu_item_id')::uuid
    and i.restaurant_id = v_restaurant.id and i.is_available = true;

  insert into public.table_sessions(restaurant_id, table_id, status, verification_method, verified_at, expires_at)
  values(v_restaurant.id, v_table.id, 'active', 'table_qr_token', now(), now() + interval '4 hours')
  returning id into v_session_id;

  insert into public.orders(restaurant_id, table_id, session_id, state, payment_state,
    idempotency_key, subtotal_minor, tax_minor, total_minor, currency)
  values(v_restaurant.id, v_table.id, v_session_id, 'placed', 'unpaid',
    p_idempotency_key, v_subtotal, 0, v_subtotal, 'NPR')
  returning id into v_order_id;

  update public.orders set customer_note = nullif(trim(p_customer_note), '') where id = v_order_id;

  for v_row in
    select i.id as menu_item_id, i.name, i.price_minor, (e->>'quantity')::integer as quantity
    from jsonb_array_elements(p_items) e
    join public.menu_items i on i.id = (e->>'menu_item_id')::uuid
      and i.restaurant_id = v_restaurant.id and i.is_available = true
  loop
    insert into public.order_items(restaurant_id, order_id, menu_item_id,
      item_name_snapshot, quantity, unit_price_minor, notes)
    values(v_restaurant.id, v_order_id, v_row.menu_item_id,
      v_row.name, v_row.quantity, v_row.price_minor, null);
  end loop;

  insert into public.audit_logs(restaurant_id, actor_user_id, action, target_type, target_id, metadata)
  values(v_restaurant.id, null, 'guest_order_created', 'order', v_order_id,
    jsonb_build_object('table_id', v_table.id, 'item_count', v_count));

  return jsonb_build_object('order_id', v_order_id, 'state', 'placed',
    'total_minor', v_subtotal, 'currency', 'NPR', 'duplicate', false);
end;
$$;

revoke all on function public.get_public_qr_menu(text,text) from public;
revoke all on function public.create_public_qr_order(text,text,text,jsonb,text) from public;
grant execute on function public.get_public_qr_menu(text,text) to anon, authenticated;
grant execute on function public.create_public_qr_order(text,text,text,jsonb,text) to anon, authenticated;

-- Keep the QR bearer secret out of normal tenant table reads. Re-grant only safe columns.
revoke select on public.restaurant_tables from authenticated, anon;
grant select (id, restaurant_id, table_code, display_name, capacity, state) on public.restaurant_tables to authenticated;

-- Only owner/manager can rotate a table's public QR secret. The returned token is
-- shown once; store it in the printed QR and rotate immediately if the QR is copied.
create or replace function public.rotate_table_qr_token(p_restaurant_id uuid, p_table_id uuid)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_role public.member_role;
  v_token text;
begin
  select role into v_role from public.restaurant_memberships
  where restaurant_id = p_restaurant_id and user_id = auth.uid() and is_active = true;
  if v_role is null or v_role not in ('owner','manager') then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  update public.restaurant_tables
  set public_qr_token = encode(gen_random_bytes(24), 'hex')
  where id = p_table_id and restaurant_id = p_restaurant_id
  returning public_qr_token into v_token;
  if v_token is null then raise exception 'Table not found' using errcode = 'P0002'; end if;
  return v_token;
end;
$$;
revoke all on function public.rotate_table_qr_token(uuid,uuid) from public;
grant execute on function public.rotate_table_qr_token(uuid,uuid) to authenticated;
