-- Phase 48: tenant-scoped, explainable sales forecasting and customer behaviour.
create or replace function public.get_advanced_business_intelligence(
  p_restaurant_id uuid,
  p_days integer default 30
) returns jsonb
language plpgsql stable security definer set search_path=public,pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_days integer := case when p_days in (7,30,90) then p_days else 30 end;
  v_result jsonb;
begin
  if v_user is null then raise exception 'unauthorized' using errcode='28000'; end if;
  if p_restaurant_id is null then raise exception 'restaurant required' using errcode='22023'; end if;
  if not exists(select 1 from public.restaurant_memberships m where m.restaurant_id=p_restaurant_id and m.user_id=v_user and m.is_active and m.role in ('owner','manager')) then
    raise exception 'forbidden' using errcode='42501';
  end if;
  with paid as (
    select o.id,o.customer_id,o.total_minor,o.created_at
    from public.orders o where o.restaurant_id=p_restaurant_id and o.payment_state='paid'
      and o.state not in ('cancelled','rejected') and o.created_at >= now()-interval '56 days'
  ), daily as (
    select (created_at at time zone (select timezone from public.restaurants where id=p_restaurant_id))::date as day,
      sum(total_minor)::bigint as revenue,count(*)::bigint as orders from paid group by 1
  ), calendar as (
    select g::date as day from generate_series(
      (now() at time zone (select timezone from public.restaurants where id=p_restaurant_id))::date-56,
      (now() at time zone (select timezone from public.restaurants where id=p_restaurant_id))::date-1, interval '1 day') g
  ), weekdays as (
    select extract(dow from c.day)::integer as weekday,
      round(avg(coalesce(d.revenue,0)))::bigint as avg_revenue,round(avg(coalesce(d.orders,0)))::bigint as avg_orders,count(*)::integer as samples
    from calendar c left join daily d on d.day=c.day group by 1
  ), next_days as (
    select g::date as forecast_day,extract(dow from g)::integer as weekday
    from generate_series((now() at time zone (select timezone from public.restaurants where id=p_restaurant_id))::date+1,
      (now() at time zone (select timezone from public.restaurants where id=p_restaurant_id))::date+7,interval '1 day') g
  ), forecast as (
    select n.forecast_day,coalesce(w.avg_revenue,0) as projected_revenue_minor,
      coalesce(w.avg_orders,0) as projected_paid_orders,coalesce(w.samples,0) as historical_samples
    from next_days n left join weekdays w using(weekday)
  ), customer_stats as (
    select count(*)::bigint as customers,
      count(*) filter(where c.orders_count>=2)::bigint as repeat_customers,
      count(*) filter(where c.last_order>=now()-make_interval(days=>v_days))::bigint as active_customers
    from (select customer_id,count(*) as orders_count,max(created_at) as last_order from public.orders
      where restaurant_id=p_restaurant_id and payment_state='paid' and state not in ('cancelled','rejected')
        and customer_id is not null group by customer_id) c
  ), totals as (
    select count(*)::bigint as paid_orders,coalesce(sum(total_minor),0)::bigint as revenue,
      count(distinct customer_id)::bigint as unique_customers
    from public.orders where restaurant_id=p_restaurant_id and payment_state='paid'
      and state not in ('cancelled','rejected') and created_at>=now()-make_interval(days=>v_days)
  )
  select jsonb_build_object(
    'generated_at',now(),'period_days',v_days,'currency','NPR',
    'method','Weekday averages from up to 8 weeks of recorded paid orders; directional heuristic, not machine learning.',
    'summary',jsonb_build_object('paid_revenue_minor',t.revenue,'paid_orders',t.paid_orders,'unique_customers',t.unique_customers,
      'repeat_customer_rate_pct',case when cs.customers=0 then 0 else round(cs.repeat_customers::numeric*100/cs.customers,1) end,
      'active_customers',cs.active_customers),
    'weekday_profile',coalesce((select jsonb_agg(jsonb_build_object('weekday',weekday,'average_revenue_minor',avg_revenue,'average_paid_orders',avg_orders,'historical_samples',samples) order by weekday) from weekdays),'[]'::jsonb),
    'sales_forecast',coalesce((select jsonb_agg(to_jsonb(f) order by forecast_day) from forecast f),'[]'::jsonb),
    'forecast_total_revenue_minor',coalesce((select sum(projected_revenue_minor) from forecast),0),
    'forecast_total_orders',coalesce((select sum(projected_paid_orders) from forecast),0),
    'customer_behaviour',jsonb_build_object('customers_with_paid_orders',cs.customers,'repeat_customers',cs.repeat_customers,
      'repeat_customer_rate_pct',case when cs.customers=0 then 0 else round(cs.repeat_customers::numeric*100/cs.customers,1) end,
      'active_customers_in_period',cs.active_customers),
    'recommendations',jsonb_build_array(
      jsonb_build_object('title','Plan around weekday demand','detail','Compare the seven-day weekday forecast with staffing and ingredient availability; low historical sample counts reduce reliability.'),
      case when cs.customers>0 and cs.repeat_customers::numeric/cs.customers<0.25 then jsonb_build_object('title','Review repeat-customer experience','detail','Repeat-customer share is below 25% of customers with paid orders; review service feedback and menu consistency.')
      else jsonb_build_object('title','Protect returning-customer experience','detail','Monitor repeat orders and maintain consistent service for returning customers.') end)
  ) into v_result from totals t cross join customer_stats cs;
  return v_result;
end;
$$;
revoke all on function public.get_advanced_business_intelligence(uuid,integer) from public,anon;
grant execute on function public.get_advanced_business_intelligence(uuid,integer) to authenticated;
comment on function public.get_advanced_business_intelligence(uuid,integer) is 'Owner/manager tenant-scoped weekday forecast and aggregate customer behaviour; explainable heuristic only.';
