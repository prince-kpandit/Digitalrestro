-- Guest order tracking is capability-based: the caller must present the table's
-- 192-bit QR bearer token AND the unguessable order UUID. Only public-safe fields
-- are returned. No anonymous table access or Realtime publication is required.
create or replace function public.get_public_qr_order_status(
  p_slug text,
  p_qr_token text,
  p_order_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_restaurant_id uuid;
  v_table_id uuid;
  v_order public.orders%rowtype;
  v_items jsonb;
begin
  if p_slug is null or length(p_slug) not between 1 and 80
     or p_qr_token is null or length(p_qr_token) <> 48
     or p_order_id is null then
    raise exception 'Invalid tracking request' using errcode = '22023';
  end if;

  select r.id, t.id into v_restaurant_id, v_table_id
  from public.restaurants r
  join public.restaurant_tables t on t.restaurant_id = r.id
  where r.slug = lower(p_slug) and t.public_qr_token = p_qr_token;

  if v_restaurant_id is null then
    raise exception 'Order not found' using errcode = 'P0002';
  end if;

  select * into v_order
  from public.orders o
  where o.id = p_order_id
    and o.restaurant_id = v_restaurant_id
    and o.table_id = v_table_id;

  if not found then
    raise exception 'Order not found' using errcode = 'P0002';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'name', oi.item_name_snapshot,
    'quantity', oi.quantity
  ) order by oi.item_name_snapshot), '[]'::jsonb)
  into v_items
  from public.order_items oi
  where oi.order_id = v_order.id and oi.restaurant_id = v_restaurant_id;

  return jsonb_build_object(
    'order_id', v_order.id,
    'state', v_order.state,
    'payment_state', v_order.payment_state,
    'total_minor', v_order.total_minor,
    'currency', v_order.currency,
    'created_at', v_order.created_at,
    'items', v_items
  );
end;
$$;

revoke all on function public.get_public_qr_order_status(text,text,uuid) from public;
grant execute on function public.get_public_qr_order_status(text,text,uuid) to anon, authenticated;
