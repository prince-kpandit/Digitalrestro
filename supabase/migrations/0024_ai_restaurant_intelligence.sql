-- Phase 32: explainable, tenant-scoped restaurant intelligence.
-- This is deterministic analytics/rules, not a third-party LLM or an ML guarantee.
create or replace function public.get_ai_restaurant_insights(
  p_restaurant_id uuid,
  p_days integer default 30
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_days integer := case when p_days in (7, 30, 90) then p_days else 30 end;
  v_result jsonb;
begin
  if v_user is null then raise exception 'unauthorized' using errcode = '28000'; end if;
  if p_restaurant_id is null then raise exception 'restaurant required' using errcode = '22023'; end if;
  if not exists (
    select 1 from public.restaurant_memberships m
    where m.restaurant_id = p_restaurant_id and m.user_id = v_user
      and m.is_active = true and m.role in ('owner', 'manager')
  ) then raise exception 'forbidden' using errcode = '42501'; end if;

  with paid_orders as (
    select id, total_minor, created_at
    from public.orders
    where restaurant_id = p_restaurant_id and payment_state = 'paid'
      and state <> 'cancelled' and created_at >= now() - make_interval(days => greatest(v_days, 14))
  ),
  product_demand as (
    select oi.menu_item_id, max(oi.item_name_snapshot) as item_name,
      (sum(oi.quantity) filter (where po.created_at >= now() - interval '7 days'))::bigint as units_last_7,
      (sum(oi.quantity) filter (where po.created_at >= now() - interval '14 days'
        and po.created_at < now() - interval '7 days'))::bigint as units_previous_7,
      coalesce(sum(oi.quantity) filter (where po.created_at >= now() - interval '14 days'), 0)::numeric as units_14
    from public.order_items oi join paid_orders po on po.id = oi.order_id
    where oi.restaurant_id = p_restaurant_id
    group by oi.menu_item_id
  ),
  forecast_products as (
    select menu_item_id, item_name, coalesce(units_last_7, 0) as units_last_7,
      coalesce(units_previous_7, 0) as units_previous_7,
      round(units_14 / 2.0, 1) as expected_units_next_7_days,
      case when coalesce(units_previous_7,0)=0 and coalesce(units_last_7,0)>0 then 'new_or_reactivated'
        when coalesce(units_previous_7,0)=0 then 'insufficient_comparison_data'
        when units_last_7 > units_previous_7 then 'rising'
        when units_last_7 < units_previous_7 then 'falling'
        else 'stable' end as trend
    from product_demand
    order by units_14 desc, item_name
    limit 10
  ),
  hourly_demand as (
    select extract(hour from timezone((select r.timezone from public.restaurants r where r.id = p_restaurant_id), created_at))::integer as hour_of_day, count(*)::bigint as paid_orders
    from paid_orders group by 1 order by paid_orders desc, hour_of_day limit 3
  ),
  ingredient_usage_parts as (
    select ri.inventory_item_id, oi.quantity * ri.quantity_per_menu_item as used_qty
    from public.order_items oi
    join public.orders o on o.id = oi.order_id and o.restaurant_id = oi.restaurant_id
    join public.recipe_ingredients ri on ri.restaurant_id = oi.restaurant_id and ri.menu_item_id = oi.menu_item_id
    where oi.restaurant_id = p_restaurant_id and o.payment_state = 'paid' and o.state <> 'cancelled'
      and o.created_at >= now() - interval '7 days'
    union all
    select roi.inventory_item_id, oi.quantity * roi.quantity_per_option as used_qty
    from public.order_items oi
    join public.orders o on o.id = oi.order_id and o.restaurant_id = oi.restaurant_id
    cross join lateral jsonb_array_elements(coalesce(oi.option_snapshot, '[]'::jsonb)) selected_option
    join public.recipe_option_ingredients roi on roi.restaurant_id = oi.restaurant_id
      and roi.menu_item_id = oi.menu_item_id and roi.option_kind = selected_option->>'kind'
      and roi.option_id = (selected_option->>'id')::uuid
    where oi.restaurant_id = p_restaurant_id and o.payment_state = 'paid' and o.state <> 'cancelled'
      and o.created_at >= now() - interval '7 days'
  ),
  ingredient_usage as (
    select inventory_item_id, sum(used_qty)::numeric(14,3) as used_7d
    from ingredient_usage_parts group by inventory_item_id
  ),
  purchase_suggestions as (
    select inv.id as inventory_item_id, inv.name, inv.unit,
      inv.quantity_on_hand, inv.reorder_level,
      coalesce(u.used_7d,0) as estimated_used_last_7_days,
      greatest(inv.reorder_level - inv.quantity_on_hand, coalesce(u.used_7d,0) - inv.quantity_on_hand, 0)::numeric(14,3) as suggested_minimum_restock
    from public.inventory_items inv
    left join ingredient_usage u on u.inventory_item_id = inv.id
    where inv.restaurant_id = p_restaurant_id and inv.is_active = true
      and (inv.quantity_on_hand <= inv.reorder_level or
        (coalesce(u.used_7d,0) > 0 and inv.quantity_on_hand < u.used_7d))
    order by (inv.reorder_level - inv.quantity_on_hand) desc, inv.name
    limit 20
  ),
  trend_totals as (
    select
      coalesce(sum(total_minor) filter (where created_at >= now() - interval '7 days'),0)::bigint as recent_revenue,
      coalesce(sum(total_minor) filter (where created_at >= now() - interval '14 days'
        and created_at < now() - interval '7 days'),0)::bigint as previous_revenue,
      (count(*) filter (where created_at >= now() - interval '7 days'))::bigint as recent_orders,
      (count(*) filter (where created_at >= now() - interval '14 days'
        and created_at < now() - interval '7 days'))::bigint as previous_orders
    from paid_orders
  )
  select jsonb_build_object(
    'generated_at', now(), 'period_days', v_days, 'currency', 'NPR',
    'method', 'Explainable heuristics using paid orders, recipe quantities and current stock; not machine learning.',
    'sales_trend', jsonb_build_object(
      'recent_7d_revenue_minor', trend_totals.recent_revenue,
      'previous_7d_revenue_minor', trend_totals.previous_revenue,
      'recent_7d_paid_orders', trend_totals.recent_orders,
      'previous_7d_paid_orders', trend_totals.previous_orders,
      'revenue_direction', case when trend_totals.recent_revenue > trend_totals.previous_revenue then 'up'
        when trend_totals.recent_revenue < trend_totals.previous_revenue then 'down' else 'flat' end
    ),
    'product_demand_forecast', coalesce((select jsonb_agg(to_jsonb(fp)) from forecast_products fp), '[]'::jsonb),
    'peak_order_hours', coalesce((select jsonb_agg(jsonb_build_object('hour', hour_of_day, 'paid_orders', paid_orders)) from hourly_demand), '[]'::jsonb),
    'purchase_suggestions', coalesce((select jsonb_agg(to_jsonb(ps)) from purchase_suggestions ps), '[]'::jsonb),
    'recommendations', jsonb_build_array(
      case when trend_totals.recent_revenue > trend_totals.previous_revenue
        then jsonb_build_object('priority','positive','title','Paid revenue is trending up','detail','Compare staffing and ingredient availability against the busier recent week.')
        when trend_totals.recent_revenue < trend_totals.previous_revenue
        then jsonb_build_object('priority','review','title','Paid revenue is below the previous week','detail','Review opening hours, menu availability and recorded promotions before changing prices.')
        else jsonb_build_object('priority','info','title','Paid revenue is broadly flat','detail','Monitor the next week and compare product-level demand before making changes.') end,
      case when exists(select 1 from purchase_suggestions)
        then jsonb_build_object('priority','action','title','Review ingredient restock suggestions','detail','Suggestions are based on reorder levels and recorded recipe usage; verify supplier pack sizes before purchasing.')
        else jsonb_build_object('priority','positive','title','No immediate restock trigger found','detail','Keep inventory counts current; missing recipes can make usage estimates incomplete.') end
    )
  ) into v_result
  from trend_totals;
  return v_result;
end;
$$;

revoke all on function public.get_ai_restaurant_insights(uuid, integer) from public, anon;
grant execute on function public.get_ai_restaurant_insights(uuid, integer) to authenticated;
comment on function public.get_ai_restaurant_insights(uuid, integer) is
  'Tenant-scoped explainable operational insights. Not an ML model, financial forecast guarantee, or purchase order.';
