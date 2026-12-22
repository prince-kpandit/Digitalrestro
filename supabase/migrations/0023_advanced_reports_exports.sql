-- Phase 31: tenant-scoped reporting datasets for CSV exports.
-- Monetary values are returned in paisa/minor units; this is not a net-profit report.
create index if not exists inventory_deductions_report_idx
  on public.order_inventory_deductions(restaurant_id, created_at desc);
create index if not exists inventory_wastage_report_idx
  on public.inventory_wastage(restaurant_id, created_at desc);

create or replace function public.get_restaurant_report(
  p_restaurant_id uuid, p_report_type text, p_days integer default 30
) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_role public.member_role;
  v_days integer := case when p_days in (7,30,90) then p_days else 30 end;
  v_rows jsonb;
begin
  if v_user is null then raise exception 'unauthorized' using errcode='28000'; end if;
  if p_restaurant_id is null then raise exception 'restaurant required' using errcode='22023'; end if;
  select role into v_role from public.restaurant_memberships
   where restaurant_id=p_restaurant_id and user_id=v_user and is_active=true;
  if v_role is null or v_role not in ('owner','manager') then raise exception 'forbidden' using errcode='42501'; end if;

  if p_report_type='sales' then
    select coalesce(jsonb_agg(to_jsonb(daily) order by daily.day),'[]'::jsonb) into v_rows
    from (
      select d.day::date as day,count(o.id)::bigint as paid_orders,
        coalesce(sum(o.total_minor),0)::bigint as revenue_paisa
      from generate_series(current_date-(v_days-1),current_date,interval '1 day') d(day)
      left join public.orders o on o.restaurant_id=p_restaurant_id and o.created_at::date=d.day::date
        and o.payment_state='paid' and o.state<>'cancelled'
      group by d.day
    ) daily;
  elsif p_report_type='products' then
    select coalesce(jsonb_agg(jsonb_build_object(
      'menu_item',x.item_name,'units_sold',x.units_sold,'sales_paisa',x.sales_paisa
    ) order by x.units_sold desc,x.sales_paisa desc),'[]'::jsonb) into v_rows
    from (select max(oi.item_name_snapshot) item_name,sum(oi.quantity)::bigint units_sold,
        sum(oi.quantity*oi.unit_price_minor)::bigint sales_paisa
      from public.order_items oi join public.orders o on o.id=oi.order_id and o.restaurant_id=oi.restaurant_id
      where oi.restaurant_id=p_restaurant_id and o.payment_state='paid' and o.state<>'cancelled'
        and o.created_at>=now()-make_interval(days=>v_days)
      group by oi.menu_item_id) x;
  elsif p_report_type='inventory' then
    select coalesce(jsonb_agg(jsonb_build_object(
      'ingredient',i.name,'unit',i.unit,'quantity_consumed',x.quantity_consumed
    ) order by i.name),'[]'::jsonb) into v_rows
    from (select inventory_item_id,sum(quantity_deducted)::numeric(14,3) quantity_consumed
      from public.order_inventory_deductions where restaurant_id=p_restaurant_id
       and created_at>=now()-make_interval(days=>v_days) group by inventory_item_id) x
    join public.inventory_items i on i.id=x.inventory_item_id and i.restaurant_id=p_restaurant_id;
  elsif p_report_type='wastage' then
    select coalesce(jsonb_agg(jsonb_build_object(
      'date',w.created_at::date,'ingredient',i.name,'unit',i.unit,'quantity',w.quantity,
      'estimated_cost_paisa',round(w.quantity*i.unit_cost_paisa)::bigint,'reason',w.reason
    ) order by w.created_at desc),'[]'::jsonb) into v_rows
    from public.inventory_wastage w join public.inventory_items i
      on i.id=w.inventory_item_id and i.restaurant_id=w.restaurant_id
    where w.restaurant_id=p_restaurant_id and w.created_at>=now()-make_interval(days=>v_days);
  elsif p_report_type='expenses' then
    select coalesce(jsonb_agg(jsonb_build_object(
      'date',e.expense_date,'category',e.category,'description',coalesce(e.description,''),'amount_paisa',e.amount_paisa
    ) order by e.expense_date desc,e.created_at desc),'[]'::jsonb) into v_rows
    from public.restaurant_expenses e
    where e.restaurant_id=p_restaurant_id and e.expense_date>=current_date-(v_days-1) and e.expense_date<=current_date;
  else
    raise exception 'unsupported report type' using errcode='22023';
  end if;
  return jsonb_build_object('report_type',p_report_type,'period_days',v_days,'currency','NPR','generated_at',now(),'rows',coalesce(v_rows,'[]'::jsonb));
end $$;
revoke all on function public.get_restaurant_report(uuid,text,integer) from public,anon;
grant execute on function public.get_restaurant_report(uuid,text,integer) to authenticated;
