-- Phase 23: staff-only, auditable cash/counter payment confirmation.
-- Customer payment preference never settles an order; an authenticated staff RPC does.
create or replace function public.confirm_cash_counter_payment(
  p_restaurant_id uuid,
  p_order_id uuid,
  p_method text,
  p_reference text,
  p_idempotency_key text
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order public.orders%rowtype;
  v_payment_id uuid;
  v_existing_order_id uuid;
  v_actor uuid := auth.uid();
begin
  if v_actor is null then raise exception 'unauthenticated' using errcode = '28000'; end if;
  if p_method not in ('cash', 'counter')
     or p_idempotency_key is null
     or length(p_idempotency_key) not between 16 and 100
     or p_idempotency_key !~ '^[A-Za-z0-9_-]+$'
     or (p_reference is not null and length(p_reference) > 120) then
    raise exception 'invalid confirmation' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.restaurant_memberships m
    where m.restaurant_id = p_restaurant_id and m.user_id = v_actor
      and m.is_active = true and m.role in ('owner', 'manager', 'staff')
  ) then raise exception 'forbidden' using errcode = '42501'; end if;

  select * into v_order from public.orders
  where id = p_order_id and restaurant_id = p_restaurant_id
  for update;
  if not found then raise exception 'order not found' using errcode = 'P0002'; end if;

  -- A retry with the same idempotency key is safe; a new confirmation is not.
  select id, order_id into v_payment_id, v_existing_order_id from public.payments
  where restaurant_id = p_restaurant_id and idempotency_key = p_idempotency_key;
  if found then
    if v_existing_order_id = p_order_id and v_order.payment_state = 'paid' then
      return jsonb_build_object('order_id', v_order.id, 'payment_state', 'paid', 'duplicate', true);
    end if;
    raise exception 'confirmation key already used' using errcode = '23505';
  end if;

  if v_order.payment_state = 'paid' then raise exception 'order already paid' using errcode = '23505'; end if;
  if v_order.state in ('cancelled', 'closed') then raise exception 'order is not payable' using errcode = '22023'; end if;
  if v_order.payment_method <> p_method then raise exception 'payment method does not match guest selection' using errcode = '22023'; end if;

  insert into public.payments(restaurant_id, order_id, provider, provider_reference,
    state, amount_minor, currency, idempotency_key, verified_at)
  values(p_restaurant_id, p_order_id, p_method, nullif(trim(p_reference), ''),
    'paid', v_order.total_minor, v_order.currency, p_idempotency_key, now())
  returning id into v_payment_id;

  update public.orders set payment_state = 'paid'
  where id = p_order_id and restaurant_id = p_restaurant_id and payment_state <> 'paid';

  insert into public.audit_logs(restaurant_id, actor_user_id, action, target_type, target_id, metadata)
  values(p_restaurant_id, v_actor, 'staff_payment_confirmed', 'order', p_order_id,
    jsonb_build_object('payment_id', v_payment_id, 'method', p_method,
      'amount_minor', v_order.total_minor, 'reference_supplied', p_reference is not null));

  return jsonb_build_object('order_id', p_order_id, 'payment_id', v_payment_id,
    'payment_state', 'paid', 'duplicate', false);
end;
$$;

revoke all on function public.confirm_cash_counter_payment(uuid,uuid,text,text,text)
  from public, anon;
grant execute on function public.confirm_cash_counter_payment(uuid,uuid,text,text,text)
  to authenticated;
comment on function public.confirm_cash_counter_payment(uuid,uuid,text,text,text) is
  'Only active owner/manager/staff may record cash or counter payment; locks order, prevents double settlement, writes payment and audit log atomically.';
