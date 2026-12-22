-- Phase 44: tenant-scoped inventory usage forecasting and replenishment guidance.
-- Forecasts are advisory only; they never create purchase orders or alter stock.
create index if not exists inventory_movements_forecast_idx
  on public.inventory_movements(restaurant_id, item_id, direction, created_at desc);

create or replace function public.get_inventory_forecast(
  p_restaurant_id uuid,
  p_lookback_days integer default 30,
  p_target_cover_days integer default 14
) returns table (
  item_id uuid,
  item_name text,
  unit text,
  quantity_on_hand numeric,
  reorder_level numeric,
  usage_in_period numeric,
  average_daily_usage numeric,
  estimated_days_remaining numeric,
  suggested_reorder_quantity numeric,
  forecast_status text
)
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_user uuid := auth.uid(); v_role public.member_role;
begin
  if v_user is null then raise exception 'unauthorized'; end if;
  if p_lookback_days is null or p_lookback_days not between 7 and 90
     or p_target_cover_days is null or p_target_cover_days not between 1 and 60 then
    raise exception 'invalid forecast range';
  end if;
  select rm.role into v_role from public.restaurant_memberships rm
   where rm.restaurant_id=p_restaurant_id and rm.user_id=v_user and rm.is_active=true;
  if v_role is null or v_role not in ('owner','manager') then raise exception 'forbidden'; end if;

  return query
  with usage as (
    select m.item_id, coalesce(sum(m.quantity),0)::numeric(14,3) as used
      from public.inventory_movements m
     where m.restaurant_id=p_restaurant_id and m.direction='out'
       and m.created_at >= now() - make_interval(days => p_lookback_days)
     group by m.item_id
  )
  select i.id, i.name, i.unit, i.quantity_on_hand, i.reorder_level,
    coalesce(u.used,0)::numeric(14,3),
    (coalesce(u.used,0) / p_lookback_days)::numeric(14,3),
    case when coalesce(u.used,0)>0
      then (i.quantity_on_hand / (u.used / p_lookback_days))::numeric(14,1)
      else null end,
    greatest(0, ((coalesce(u.used,0) / p_lookback_days) * p_target_cover_days) - i.quantity_on_hand)::numeric(14,3),
    case when i.quantity_on_hand <= i.reorder_level then 'low_stock'
         when coalesce(u.used,0)=0 then 'no_usage_data'
         when i.quantity_on_hand / (u.used / p_lookback_days) <= p_target_cover_days then 'reorder_soon'
         else 'healthy' end
  from public.inventory_items i left join usage u on u.item_id=i.id
  where i.restaurant_id=p_restaurant_id and i.is_active=true
  order by case when i.quantity_on_hand <= i.reorder_level then 0
                when coalesce(u.used,0)>0 and i.quantity_on_hand/(u.used/p_lookback_days)<=p_target_cover_days then 1
                else 2 end, i.name;
end $$;
revoke all on function public.get_inventory_forecast(uuid,integer,integer) from public, anon;
grant execute on function public.get_inventory_forecast(uuid,integer,integer) to authenticated;
