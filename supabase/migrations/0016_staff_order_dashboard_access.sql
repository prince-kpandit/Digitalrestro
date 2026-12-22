-- Phase 24: allow active staff members to operate the shared order workflow.
-- Tenant scoping, transition validation, row locking, idempotency and audit logging remain enforced in SQL.
create or replace function public.transition_kitchen_order(
  p_restaurant_id uuid, p_order_id uuid, p_target_status text, p_idempotency_key text
) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_role public.member_role;
  v_current public.order_state;
  v_target public.order_state;
begin
  if v_user is null then raise exception 'unauthorized'; end if;
  if p_idempotency_key is null or length(p_idempotency_key) < 8 or length(p_idempotency_key) > 128 then
    raise exception 'invalid idempotency key';
  end if;
  if p_target_status not in ('accepted','preparing','ready','served','cancelled') then
    raise exception 'invalid target state';
  end if;
  select role into v_role from public.restaurant_memberships
   where restaurant_id = p_restaurant_id and user_id = v_user and is_active;
  if v_role is null or v_role not in ('owner','manager','staff','kitchen') then raise exception 'forbidden'; end if;

  v_target := p_target_status::public.order_state;
  select state into v_current from public.orders
   where id = p_order_id and restaurant_id = p_restaurant_id for update;
  if v_current is null then raise exception 'order not found'; end if;

  insert into public.order_transition_requests(restaurant_id,order_id,idempotency_key,target_state)
   values(p_restaurant_id,p_order_id,p_idempotency_key,v_target)
   on conflict(restaurant_id,idempotency_key) do nothing;
  if not found then return jsonb_build_object('status','duplicate','order_id',p_order_id); end if;

  if not ((v_current = 'placed' and v_target in ('accepted','cancelled'))
       or (v_current = 'accepted' and v_target in ('preparing','cancelled'))
       or (v_current = 'preparing' and v_target = 'ready')
       or (v_current = 'ready' and v_target = 'served')) then
    raise exception 'invalid transition % -> %', v_current, v_target;
  end if;

  update public.orders set state = v_target where id = p_order_id and restaurant_id = p_restaurant_id;
  insert into public.audit_logs(restaurant_id,actor_user_id,action,target_type,target_id,metadata)
   values(p_restaurant_id,v_user,'order.state.transition','order',p_order_id,
    jsonb_build_object('from',v_current,'to',v_target,'idempotency_key',p_idempotency_key));
  return jsonb_build_object('status','updated','from',v_current,'to',v_target,'order_id',p_order_id);
end $$;

revoke all on function public.transition_kitchen_order(uuid,uuid,text,text) from public, anon;
grant execute on function public.transition_kitchen_order(uuid,uuid,text,text) to authenticated;
comment on function public.transition_kitchen_order(uuid,uuid,text,text) is
  'Active owner, manager, staff and kitchen members may advance tenant-scoped orders through valid transitions; row-locked, idempotent and audited.';
