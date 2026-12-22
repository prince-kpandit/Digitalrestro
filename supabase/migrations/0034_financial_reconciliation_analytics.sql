-- Phase 42: tenant-scoped financial reconciliation. Revenue counts only staff-confirmed paid orders.
create index if not exists orders_financial_reconciliation_idx
  on public.orders (restaurant_id, created_at desc, payment_state, payment_method);

create or replace function public.get_financial_reconciliation(p_restaurant_id uuid, p_days integer default 30)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare
  v_actor uuid:=auth.uid(); v_days integer;
  v_result jsonb;
begin
  if v_actor is null then raise exception 'unauthenticated' using errcode='28000'; end if;
  if p_restaurant_id is null then raise exception 'restaurant required' using errcode='22023'; end if;
  select 1 into v_days from public.restaurant_memberships
   where restaurant_id=p_restaurant_id and user_id=v_actor and is_active and role in ('owner','manager');
  if not found then raise exception 'forbidden' using errcode='42501'; end if;
  v_days:=case when p_days in (7,30,90) then p_days else 30 end;
  with period_orders as (
    select id,state,payment_state,payment_method,total_minor,created_at
    from public.orders where restaurant_id=p_restaurant_id
      and created_at >= now()-make_interval(days=>v_days)
  ), paid as (
    select * from period_orders where payment_state='paid' and state<>'cancelled'
  ), summary as (
    select
      coalesce(sum(total_minor) filter(where payment_state='paid' and state<>'cancelled'),0)::bigint paid_total_minor,
      count(*) filter(where payment_state='paid' and state<>'cancelled')::bigint paid_count,
      coalesce(sum(total_minor) filter(where payment_state<>'paid' and state<>'cancelled'),0)::bigint outstanding_minor,
      count(*) filter(where payment_state<>'paid' and state<>'cancelled')::bigint outstanding_count,
      coalesce(sum(total_minor) filter(where state='cancelled'),0)::bigint cancelled_value_minor,
      count(*) filter(where state='cancelled')::bigint cancelled_count,
      coalesce(sum(total_minor) filter(where payment_state='paid' and state<>'cancelled' and payment_method='cash'),0)::bigint cash_paid_minor,
      count(*) filter(where payment_state='paid' and state<>'cancelled' and payment_method='cash')::bigint cash_paid_count,
      coalesce(sum(total_minor) filter(where payment_state='paid' and state<>'cancelled' and payment_method='counter'),0)::bigint counter_paid_minor,
      count(*) filter(where payment_state='paid' and state<>'cancelled' and payment_method='counter')::bigint counter_paid_count
    from period_orders
  ), invoices as (
    select count(*)::bigint invoice_count from public.billing_invoices
    where restaurant_id=p_restaurant_id and issued_at>=now()-make_interval(days=>v_days)
  ), daily as (
    select d.day::date day,
      coalesce(sum(p.total_minor),0)::bigint paid_revenue_minor,
      count(p.id)::bigint paid_orders,
      coalesce(sum(p.total_minor) filter(where p.payment_method='cash'),0)::bigint cash_minor,
      coalesce(sum(p.total_minor) filter(where p.payment_method='counter'),0)::bigint counter_minor
    from generate_series(current_date-(v_days-1),current_date,interval '1 day') d(day)
    left join paid p on p.created_at::date=d.day::date
    group by d.day order by d.day
  )
  select jsonb_build_object(
    'period_days',v_days,'currency','NPR','generated_at',now(),
    'summary',jsonb_build_object(
      'paid_revenue_minor',summary.paid_total_minor,'paid_orders',summary.paid_count,
      'outstanding_minor',summary.outstanding_minor,'outstanding_orders',summary.outstanding_count,
      'cancelled_value_minor',summary.cancelled_value_minor,'cancelled_orders',summary.cancelled_count,
      'cash_paid_minor',summary.cash_paid_minor,'cash_paid_orders',summary.cash_paid_count,
      'counter_paid_minor',summary.counter_paid_minor,'counter_paid_orders',summary.counter_paid_count,
      'issued_invoices',invoices.invoice_count
    ),
    'daily',coalesce((select jsonb_agg(to_jsonb(daily) order by day) from daily),'[]'::jsonb)
  ) into v_result from summary,invoices;
  return v_result;
end; $$;
revoke all on function public.get_financial_reconciliation(uuid,integer) from public,anon;
grant execute on function public.get_financial_reconciliation(uuid,integer) to authenticated;
comment on function public.get_financial_reconciliation(uuid,integer) is 'Owner/manager only. Cash and counter totals reflect paid orders only; unpaid customer payment preference is never treated as revenue.';
