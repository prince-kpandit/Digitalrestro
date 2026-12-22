-- Phase 49: service-role-only daily operational digest. No external delivery from SQL.
create or replace function public.get_daily_operational_digest(
  p_restaurant_id uuid,
  p_report_date date
) returns jsonb
language plpgsql stable security definer set search_path=public,pg_temp as $$
declare
  v_timezone text;
  v_start timestamptz;
  v_end timestamptz;
  v_result jsonb;
begin
  if coalesce(auth.role(),'') <> 'service_role' then
    raise exception 'service role required' using errcode='42501';
  end if;
  if p_restaurant_id is null or p_report_date is null then
    raise exception 'restaurant and report date required' using errcode='22023';
  end if;
  select timezone into v_timezone from public.restaurants where id=p_restaurant_id;
  if not found then raise exception 'restaurant not found' using errcode='P0002'; end if;
  v_start := p_report_date::timestamp at time zone v_timezone;
  v_end := (p_report_date + 1)::timestamp at time zone v_timezone;

  with day_orders as (
    select id,state,payment_state,payment_method,total_minor
    from public.orders
    where restaurant_id=p_restaurant_id and created_at>=v_start and created_at<v_end
  ), order_summary as (
    select count(*)::bigint total_orders,
      count(*) filter(where state='cancelled')::bigint cancelled_orders,
      count(*) filter(where payment_state='paid' and state not in ('cancelled','rejected'))::bigint paid_orders,
      count(*) filter(where payment_state<>'paid' and state not in ('cancelled','rejected'))::bigint unpaid_orders,
      coalesce(sum(total_minor) filter(where payment_state='paid' and state not in ('cancelled','rejected')),0)::bigint paid_revenue_minor,
      coalesce(sum(total_minor) filter(where payment_state='paid' and state not in ('cancelled','rejected') and payment_method='cash'),0)::bigint cash_revenue_minor,
      coalesce(sum(total_minor) filter(where payment_state='paid' and state not in ('cancelled','rejected') and payment_method='counter'),0)::bigint counter_revenue_minor
    from day_orders
  ), stock_summary as (
    select count(*)::bigint open_low_stock_alerts from public.low_stock_alerts
    where restaurant_id=p_restaurant_id and status='open'
  ), reservation_summary as (
    select count(*)::bigint reservations,
      count(*) filter(where status='confirmed')::bigint confirmed_reservations,
      count(*) filter(where status='cancelled')::bigint cancelled_reservations
    from public.table_reservations
    where restaurant_id=p_restaurant_id and starts_at>=v_start and starts_at<v_end
  )
  select jsonb_build_object(
    'report_date',p_report_date,'timezone',v_timezone,'currency','NPR',
    'orders',to_jsonb(order_summary),
    'inventory',to_jsonb(stock_summary),
    'reservations',to_jsonb(reservation_summary),
    'generated_at',now()
  ) into v_result from order_summary cross join stock_summary cross join reservation_summary;
  return v_result;
end;
$$;
revoke all on function public.get_daily_operational_digest(uuid,date) from public,anon,authenticated;
grant execute on function public.get_daily_operational_digest(uuid,date) to service_role;
comment on function public.get_daily_operational_digest(uuid,date) is
  'Service-role-only tenant-scoped daily operational digest; revenue includes only staff-confirmed paid orders and separates cash/counter.';
