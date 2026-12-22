-- SMART DINE AI v0.6
-- Assumes v0.1-v0.5 tables: restaurants, restaurant_members, tables,
-- orders, order_items and audit_logs.

alter table public.orders
  add column if not exists priority text not null default 'normal'
    check (priority in ('low','normal','high','urgent'));

create table if not exists public.order_transition_requests (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  idempotency_key text not null,
  target_status text not null,
  created_at timestamptz not null default now(),
  unique(restaurant_id, idempotency_key)
);

alter table public.order_transition_requests enable row level security;

create or replace function public.transition_kitchen_order(
  p_order_id uuid,
  p_target_status text,
  p_idempotency_key text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_restaurant uuid;
  v_role text;
  v_current text;
  v_result jsonb;
begin
  if v_user is null then raise exception 'unauthorized'; end if;

  select restaurant_id, role into v_restaurant, v_role
  from public.restaurant_members
  where user_id=v_user
  limit 1;

  if v_role is null or v_role not in ('owner','manager','kitchen')
    then raise exception 'forbidden'; end if;

  select status into v_current
  from public.orders
  where id=p_order_id and restaurant_id=v_restaurant
  for update;

  if v_current is null then raise exception 'order not found'; end if;

  insert into public.order_transition_requests
    (restaurant_id,order_id,idempotency_key,target_status)
  values(v_restaurant,p_order_id,p_idempotency_key,p_target_status)
  on conflict (restaurant_id,idempotency_key) do nothing;

  if not found then
    return jsonb_build_object('status','duplicate','order_id',p_order_id);
  end if;

  if not (
    (v_current='pending' and p_target_status in ('accepted','rejected')) or
    (v_current='accepted' and p_target_status='preparing') or
    (v_current='preparing' and p_target_status='ready') or
    (v_current='ready' and p_target_status='served')
  ) then
    raise exception 'invalid transition % -> %',v_current,p_target_status;
  end if;

  update public.orders set status=p_target_status where id=p_order_id and restaurant_id=v_restaurant;

  insert into public.audit_logs(restaurant_id,user_id,action,entity_type,entity_id,metadata)
  values(v_restaurant,v_user,'order.status.transition','order',p_order_id,
    jsonb_build_object('from',v_current,'to',p_target_status,'idempotency_key',p_idempotency_key));

  return jsonb_build_object('status','updated','from',v_current,'to',p_target_status,'order_id',p_order_id);
end;
$$;

revoke all on function public.transition_kitchen_order(uuid,text,text) from public;
grant execute on function public.transition_kitchen_order(uuid,text,text) to authenticated;
