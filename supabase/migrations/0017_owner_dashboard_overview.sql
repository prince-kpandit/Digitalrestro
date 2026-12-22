-- Owner-only, tenant-scoped operational snapshot for the control center.
create or replace function public.get_owner_dashboard_overview(p_restaurant_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_role public.member_role;
  v_result jsonb;
begin
  if v_user is null then raise exception 'unauthorized'; end if;
  if p_restaurant_id is null then raise exception 'restaurant required'; end if;

  select role into v_role
  from public.restaurant_memberships
  where restaurant_id = p_restaurant_id and user_id = v_user and is_active = true;
  if v_role is distinct from 'owner'::public.member_role then raise exception 'forbidden'; end if;

  select jsonb_build_object(
    'generated_at', now(),
    'today', jsonb_build_object(
      'orders', count(*) filter (where o.created_at >= date_trunc('day', now())),
      'open_orders', count(*) filter (where o.state in ('placed','accepted','preparing','ready')),
      'paid_revenue_minor', coalesce(sum(o.total_minor) filter (where o.created_at >= date_trunc('day', now()) and o.payment_state = 'paid' and o.state <> 'cancelled'), 0),
      'paid_orders', count(*) filter (where o.created_at >= date_trunc('day', now()) and o.payment_state = 'paid' and o.state <> 'cancelled'),
      'unpaid_orders', count(*) filter (where o.created_at >= date_trunc('day', now()) and o.payment_state = 'unpaid' and o.state <> 'cancelled')
    ),
    'payment_preferences', jsonb_build_object(
      'cash_orders', count(*) filter (where o.created_at >= date_trunc('day', now()) and o.payment_method = 'cash'),
      'counter_orders', count(*) filter (where o.created_at >= date_trunc('day', now()) and o.payment_method = 'counter')
    ),
    'order_states', jsonb_build_object(
      'placed', count(*) filter (where o.state = 'placed'),
      'accepted', count(*) filter (where o.state = 'accepted'),
      'preparing', count(*) filter (where o.state = 'preparing'),
      'ready', count(*) filter (where o.state = 'ready')
    ),
    'active_staff', (select count(*) from public.restaurant_memberships m where m.restaurant_id = p_restaurant_id and m.is_active = true and m.role <> 'owner')
  ) into v_result
  from public.orders o
  where o.restaurant_id = p_restaurant_id;

  return coalesce(v_result, '{}'::jsonb);
end;
$$;

revoke all on function public.get_owner_dashboard_overview(uuid) from public, anon;
grant execute on function public.get_owner_dashboard_overview(uuid) to authenticated;
