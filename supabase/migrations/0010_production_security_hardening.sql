-- Production security hardening.
-- Public QR RPCs must be reachable only through the application API, where the
-- shared Redis rate limiter and request validation are enforced. The API uses
-- the server-only service-role client for these calls.
revoke all on function public.get_public_qr_menu(text,text) from public, anon, authenticated;
revoke all on function public.create_public_qr_order(text,text,text,jsonb,text) from public, anon, authenticated;
revoke all on function public.get_public_qr_order_status(text,text,uuid) from public, anon, authenticated;
revoke all on function public.get_public_qr_offers(text,text) from public, anon, authenticated;
revoke all on function public.submit_public_order_review(text,text,uuid,integer,text) from public, anon, authenticated;

grant execute on function public.get_public_qr_menu(text,text) to service_role;
grant execute on function public.create_public_qr_order(text,text,text,jsonb,text) to service_role;
grant execute on function public.get_public_qr_order_status(text,text,uuid) to service_role;
grant execute on function public.get_public_qr_offers(text,text) to service_role;
grant execute on function public.submit_public_order_review(text,text,uuid,integer,text) to service_role;

-- A pre-check gives a clear migration failure instead of silently choosing a
-- winner if historical data already contains a duplicate provider transaction.
do $$
begin
  if exists (
    select 1
    from public.payments
    where provider_transaction_id is not null
    group by provider, provider_transaction_id
    having count(*) > 1
  ) then
    raise exception 'Duplicate provider transaction IDs exist; reconcile payments before applying migration 0010';
  end if;
end $$;

-- The prior procedural duplicate check in settlement was race-prone. A unique
-- index is the final concurrency-safe protection against replay across intents.
create unique index if not exists payments_provider_transaction_uidx
  on public.payments(provider, provider_transaction_id)
  where provider_transaction_id is not null;

-- Serialize settlements by order, then payment. This matches the order-first
-- locking used by create_payment_intent and prevents payment on a cancelled or
-- closed order. The unique index above closes the concurrent replay race.
create or replace function public.settle_verified_payment(
  p_payment_id uuid,
  p_provider text,
  p_provider_reference text,
  p_provider_transaction_id text,
  p_verified_amount_minor bigint,
  p_verified_currency text
) returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_payment public.payments%rowtype;
  v_order public.orders%rowtype;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'forbidden';
  end if;
  if p_provider_transaction_id is null
     or length(p_provider_transaction_id) = 0
     or length(p_provider_transaction_id) > 200 then
    raise exception 'invalid provider transaction id';
  end if;

  -- Read the order ID, then acquire locks in the same order as intent creation.
  select * into v_payment from public.payments where id = p_payment_id;
  if not found then raise exception 'payment not found'; end if;

  select * into v_order
  from public.orders
  where id = v_payment.order_id and restaurant_id = v_payment.restaurant_id
  for update;
  if not found then raise exception 'order not found'; end if;

  select * into v_payment from public.payments where id = p_payment_id for update;
  if not found then raise exception 'payment not found'; end if;

  if v_payment.provider <> p_provider
     or v_payment.provider_reference is distinct from p_provider_reference
     or v_payment.amount_minor <> p_verified_amount_minor
     or v_payment.currency <> p_verified_currency then
    raise exception 'verified payment details do not match intent';
  end if;

  if v_payment.state = 'paid' then
    if v_payment.provider_transaction_id = p_provider_transaction_id then
      return;
    end if;
    raise exception 'payment already settled with another transaction';
  end if;
  if v_payment.state <> 'pending' then
    raise exception 'payment is not payable';
  end if;
  if v_order.state in ('cancelled', 'closed') then
    raise exception 'order is cancelled or closed';
  end if;
  if v_order.payment_state = 'paid' then
    raise exception 'order has already been paid by another payment';
  end if;

  update public.orders
  set payment_state = 'paid'
  where id = v_order.id
    and restaurant_id = v_order.restaurant_id
    and state not in ('cancelled', 'closed')
    and payment_state <> 'paid';
  if not found then
    raise exception 'order is no longer payable';
  end if;

  update public.payments
  set state = 'paid',
      provider_transaction_id = p_provider_transaction_id,
      verified_at = now()
  where id = p_payment_id;
end;
$$;

revoke all on function public.settle_verified_payment(uuid,text,text,text,bigint,text)
  from public, anon, authenticated;
grant execute on function public.settle_verified_payment(uuid,text,text,text,bigint,text)
  to service_role;
