-- Business intelligence: tenant-scoped operational analytics.
-- Revenue is recognized only from paid, non-cancelled orders. Amounts remain in minor units.
create index if not exists orders_analytics_paid_idx
  on public.orders (restaurant_id, created_at desc)
  where payment_state = 'paid' and state <> 'cancelled';
create index if not exists order_items_analytics_order_idx
  on public.order_items (restaurant_id, order_id, menu_item_id);
create index if not exists inventory_low_stock_idx
  on public.inventory_items (restaurant_id, quantity_on_hand, reorder_level)
  where is_active = true;

create or replace function public.get_business_intelligence(p_restaurant_id uuid, p_days integer default 30)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_role public.member_role;
  v_days integer;
  v_result jsonb;
begin
  if v_user is null then raise exception 'unauthorized'; end if;
  if p_restaurant_id is null then raise exception 'restaurant required'; end if;
  v_days := case when p_days in (7, 30, 90) then p_days else 30 end;

  select role into v_role
  from public.restaurant_memberships
  where restaurant_id = p_restaurant_id and user_id = v_user and is_active = true;
  if v_role is null or v_role not in ('owner', 'manager') then raise exception 'forbidden'; end if;

  with paid_orders as (
    select id, total_minor, created_at
    from public.orders
    where restaurant_id = p_restaurant_id
      and payment_state = 'paid'
      and state <> 'cancelled'
      and created_at >= now() - make_interval(days => v_days)
  ),
  revenue as (
    select coalesce(sum(total_minor), 0)::bigint as total,
           count(*)::bigint as order_count,
           coalesce(avg(total_minor), 0)::numeric(18,2) as average_order
    from paid_orders
  ),
  expense as (
    select coalesce(sum(amount_paisa), 0)::bigint as total
    from public.restaurant_expenses
    where restaurant_id = p_restaurant_id
      and expense_date >= current_date - (v_days - 1)
      and expense_date <= current_date
  ),
  daily as (
    select d.day::date as day,
      coalesce(sum(po.total_minor), 0)::bigint as revenue_minor,
      count(po.id)::bigint as paid_orders
    from generate_series(current_date - (v_days - 1), current_date, interval '1 day') d(day)
    left join paid_orders po on po.created_at::date = d.day::date
    group by d.day
    order by d.day
  ),
  products as (
    select oi.menu_item_id,
      max(oi.item_name_snapshot) as item_name,
      sum(oi.quantity)::bigint as units_sold,
      sum(oi.quantity * oi.unit_price_minor)::bigint as sales_minor
    from public.order_items oi
    join paid_orders po on po.id = oi.order_id
    where oi.restaurant_id = p_restaurant_id
    group by oi.menu_item_id
    order by units_sold desc, sales_minor desc
    limit 10
  ),
  stock as (
    select id, name, unit, quantity_on_hand, reorder_level,
      (reorder_level - quantity_on_hand) as shortage
    from public.inventory_items
    where restaurant_id = p_restaurant_id and is_active = true
      and quantity_on_hand <= reorder_level
    order by (reorder_level - quantity_on_hand) desc, name
    limit 25
  ),
  expense_categories as (
    select category, sum(amount_paisa)::bigint as amount_paisa
    from public.restaurant_expenses
    where restaurant_id = p_restaurant_id
      and expense_date >= current_date - (v_days - 1)
      and expense_date <= current_date
    group by category
    order by amount_paisa desc
  ),
  forecast as (
    select coalesce(sum(total_minor), 0)::numeric / greatest(v_days, 1) as daily_revenue_avg
    from paid_orders
  )
  select jsonb_build_object(
    'period_days', v_days,
    'currency', 'NPR',
    'generated_at', now(),
    'summary', jsonb_build_object(
      'paid_revenue_minor', revenue.total,
      'paid_order_count', revenue.order_count,
      'average_order_value_minor', revenue.average_order,
      'recorded_expenses_paisa', expense.total,
      'revenue_minus_recorded_expenses_minor', revenue.total - expense.total
    ),
    'daily_sales', coalesce((select jsonb_agg(to_jsonb(daily) order by day) from daily), '[]'::jsonb),
    'top_products', coalesce((select jsonb_agg(to_jsonb(products) order by units_sold desc) from products), '[]'::jsonb),
    'low_stock', coalesce((select jsonb_agg(to_jsonb(stock) order by shortage desc) from stock), '[]'::jsonb),
    'expenses_by_category', coalesce((select jsonb_agg(to_jsonb(expense_categories) order by amount_paisa desc) from expense_categories), '[]'::jsonb),
    'forecast', jsonb_build_object(
      'method', 'trailing-period simple average; not a machine-learning prediction',
      'average_daily_paid_revenue_minor', round(forecast.daily_revenue_avg),
      'projected_next_7_days_revenue_minor', round(forecast.daily_revenue_avg * 7),
      'top_products_expected_units_next_7_days', coalesce((
        select jsonb_agg(jsonb_build_object(
          'menu_item_id', p.menu_item_id,
          'item_name', p.item_name,
          'average_units_per_day', round(p.units_sold::numeric / greatest(v_days,1), 2),
          'projected_units_next_7_days', round((p.units_sold::numeric / greatest(v_days,1)) * 7)
        ) order by p.units_sold desc) from products p
      ), '[]'::jsonb)
    )
  ) into v_result
  from revenue, expense, forecast;

  return v_result;
end;
$$;

revoke all on function public.get_business_intelligence(uuid, integer) from public, anon;
grant execute on function public.get_business_intelligence(uuid, integer) to authenticated;
