-- Phase 22: atomically persist the order and its cash/counter payment preference.
-- The existing QR order RPC remains for backward compatibility; the application
-- route uses this RPC so an order can never exist without its selected method.
create or replace function public.create_public_qr_order_with_payment_method(
  p_slug text,
  p_qr_token text,
  p_idempotency_key text,
  p_items jsonb,
  p_customer_note text default null,
  p_payment_method text default 'cash'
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

  if p_payment_method not in ('cash', 'counter') then
    raise exception 'Invalid payment method' using errcode = '22023';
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
      'total_minor', v_existing.total_minor, 'currency', v_existing.currency,
      'payment_method', v_existing.payment_method, 'payment_state', v_existing.payment_state, 'duplicate', true);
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

  insert into public.orders(restaurant_id, table_id, session_id, state, payment_state, payment_method,
    idempotency_key, subtotal_minor, tax_minor, total_minor, currency)
  values(v_restaurant.id, v_table.id, v_session_id, 'placed', 'unpaid', p_payment_method,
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
    'total_minor', v_subtotal, 'currency', 'NPR', 'payment_method', p_payment_method,
    'payment_state', 'unpaid', 'duplicate', false);
end;
$$;


revoke all on function public.create_public_qr_order_with_payment_method(text,text,text,jsonb,text,text) from public;
grant execute on function public.create_public_qr_order_with_payment_method(text,text,text,jsonb,text,text) to anon, authenticated;
