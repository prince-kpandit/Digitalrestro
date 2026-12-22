-- Ensure composite tenant foreign-key targets exist even if the baseline was pre-created.
do $$ begin
  if not exists (select 1 from pg_constraint where conname='orders_id_restaurant_unique' and conrelid='public.orders'::regclass) then
    alter table public.orders add constraint orders_id_restaurant_unique unique(id, restaurant_id);
  end if;
  if not exists (select 1 from pg_constraint where conname='menu_items_id_restaurant_unique' and conrelid='public.menu_items'::regclass) then
    alter table public.menu_items add constraint menu_items_id_restaurant_unique unique(id, restaurant_id);
  end if;
  if not exists (select 1 from pg_constraint where conname='table_sessions_id_restaurant_unique' and conrelid='public.table_sessions'::regclass) then
    alter table public.table_sessions add constraint table_sessions_id_restaurant_unique unique(id, restaurant_id);
  end if;
end $$;

-- Smart Dine AI v1.0: payment hardening for the starter schema.
-- Apply only after 0001_initial.sql. Provider callbacks must be verified server-side.

alter table public.payments
  add column if not exists provider_transaction_id text;

create unique index if not exists payments_provider_reference_unique
  on public.payments(provider, provider_reference)
  where provider_reference is not null;

create index if not exists payments_order_state_idx
  on public.payments(restaurant_id, order_id, state, created_at desc);

create unique index if not exists payments_provider_transaction_unique
  on public.payments(provider, provider_transaction_id)
  where provider_transaction_id is not null;

-- Keep catalogue/table administration to owner/manager roles. Session writes must go
-- through a narrow server/RPC flow; broad client writes are intentionally disabled.
drop policy if exists "tenant tables all" on public.restaurant_tables;
drop policy if exists "tenant categories all" on public.menu_categories;
drop policy if exists "tenant menu items all" on public.menu_items;
drop policy if exists "tenant sessions all" on public.table_sessions;
create policy "tenant tables read" on public.restaurant_tables
  for select to authenticated using (public.is_restaurant_member(restaurant_id));
create policy "tenant tables manage" on public.restaurant_tables
  for all to authenticated using (exists(select 1 from public.restaurant_memberships m where m.restaurant_id=restaurant_tables.restaurant_id and m.user_id=auth.uid() and m.is_active and m.role in ('owner','manager')))
  with check (exists(select 1 from public.restaurant_memberships m where m.restaurant_id=restaurant_tables.restaurant_id and m.user_id=auth.uid() and m.is_active and m.role in ('owner','manager')));
create policy "tenant categories read" on public.menu_categories
  for select to authenticated using (public.is_restaurant_member(restaurant_id));
create policy "tenant categories manage" on public.menu_categories
  for all to authenticated using (exists(select 1 from public.restaurant_memberships m where m.restaurant_id=menu_categories.restaurant_id and m.user_id=auth.uid() and m.is_active and m.role in ('owner','manager')))
  with check (exists(select 1 from public.restaurant_memberships m where m.restaurant_id=menu_categories.restaurant_id and m.user_id=auth.uid() and m.is_active and m.role in ('owner','manager')));
create policy "tenant menu items read" on public.menu_items
  for select to authenticated using (public.is_restaurant_member(restaurant_id));
create policy "tenant menu items manage" on public.menu_items
  for all to authenticated using (exists(select 1 from public.restaurant_memberships m where m.restaurant_id=menu_items.restaurant_id and m.user_id=auth.uid() and m.is_active and m.role in ('owner','manager')))
  with check (exists(select 1 from public.restaurant_memberships m where m.restaurant_id=menu_items.restaurant_id and m.user_id=auth.uid() and m.is_active and m.role in ('owner','manager')));
create policy "tenant sessions read" on public.table_sessions
  for select to authenticated using (public.is_restaurant_member(restaurant_id));
revoke insert, update, delete on public.table_sessions from anon, authenticated;

-- Do not let authenticated clients set payment_state (or alter order totals) directly.
drop policy if exists "tenant orders all" on public.orders;
drop policy if exists "tenant order items all" on public.order_items;
create policy "tenant orders read" on public.orders
  for select to authenticated using (public.is_restaurant_member(restaurant_id));
create policy "tenant order items read" on public.order_items
  for select to authenticated using (public.is_restaurant_member(restaurant_id));
revoke insert, update, delete on public.orders, public.order_items from anon, authenticated;

-- Authenticated users may read tenant payments, but cannot write payment ledger rows directly.
drop policy if exists "tenant payments all" on public.payments;
drop policy if exists payments_member_read on public.payments;
create policy "tenant payments read" on public.payments
  for select to authenticated
  using (public.is_restaurant_member(restaurant_id));
revoke insert, update, delete on public.payments from anon, authenticated;

-- Create an intent using the authoritative order total. Tenant is derived from the order,
-- never accepted from the browser. Repeated calls for the same provider/order are idempotent.
create or replace function public.create_payment_intent(p_order_id uuid, p_provider text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_order public.orders%rowtype;
  v_payment public.payments%rowtype;
  v_key text;
begin
  if v_user is null then raise exception 'unauthorized'; end if;
  if p_provider not in ('esewa', 'khalti') then raise exception 'unsupported provider'; end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'order not found'; end if;
  if not exists (
    select 1 from public.restaurant_memberships m
    where m.restaurant_id = v_order.restaurant_id
      and m.user_id = v_user and m.is_active
      and m.role in ('owner', 'manager', 'staff')
  ) then raise exception 'forbidden'; end if;
  if v_order.state in ('cancelled', 'closed') or v_order.payment_state = 'paid' then
    raise exception 'order is not payable';
  end if;
  if v_order.total_minor <= 0 then raise exception 'order has no payable total'; end if;
  if v_order.total_minor > 9007199254740991 then raise exception 'order total exceeds supported provider amount range'; end if;

  v_key := p_provider || ':' || p_order_id::text;
  insert into public.payments
    (restaurant_id, order_id, provider, state, amount_minor, currency, idempotency_key)
  values
    (v_order.restaurant_id, v_order.id, p_provider, 'pending', v_order.total_minor,
     v_order.currency, v_key)
  on conflict (restaurant_id, idempotency_key) do nothing;

  select * into v_payment from public.payments
  where restaurant_id = v_order.restaurant_id and idempotency_key = v_key
  for update;
  if v_payment.provider <> p_provider or v_payment.amount_minor <> v_order.total_minor
     or v_payment.currency <> v_order.currency or v_payment.state in ('failed','refunded') then
    raise exception 'existing payment intent is not reusable';
  end if;

  return jsonb_build_object(
    'payment_id', v_payment.id,
    'amount_paisa', v_payment.amount_minor,
    'currency', v_payment.currency,
    'provider_reference', v_payment.provider_reference
  );
end;
$$;

create or replace function public.attach_payment_provider_reference(
  p_payment_id uuid, p_provider_reference text
) returns void
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare v_payment public.payments%rowtype;
begin
  if auth.uid() is null then raise exception 'unauthorized'; end if;
  if p_provider_reference is null or length(p_provider_reference) < 8 or length(p_provider_reference) > 200 then
    raise exception 'invalid provider reference';
  end if;
  select * into v_payment from public.payments where id = p_payment_id for update;
  if not found or not exists (
    select 1 from public.restaurant_memberships m
    where m.restaurant_id=v_payment.restaurant_id and m.user_id=auth.uid()
      and m.is_active and m.role in ('owner','manager','staff')
  ) then raise exception 'payment not found or forbidden'; end if;
  if v_payment.state = 'paid' then raise exception 'payment already settled'; end if;
  -- A retry may create a fresh provider-side intent for the same internal payment.
  -- Replace the previous pending reference; a callback for the old reference will no longer resolve.
  update public.payments set provider_reference = p_provider_reference, state = 'pending'
  where id = p_payment_id;
end;
$$;

-- These two functions are intentionally callable only with the Supabase service role.
-- The application server calls them only after independently verifying the provider response.
create or replace function public.find_payment_by_provider_reference(
  p_provider text, p_provider_reference text
) returns jsonb
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare v_payment public.payments%rowtype;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'forbidden'; end if;
  select * into v_payment from public.payments
  where provider = p_provider and provider_reference = p_provider_reference;
  if not found then raise exception 'payment not found'; end if;
  return jsonb_build_object(
    'payment_id', v_payment.id,
    'amount_paisa', v_payment.amount_minor,
    'currency', v_payment.currency,
    'provider', v_payment.provider,
    'status', v_payment.state
  );
end;
$$;

create or replace function public.settle_verified_payment(
  p_payment_id uuid,
  p_provider text,
  p_provider_reference text,
  p_provider_transaction_id text,
  p_verified_amount_minor bigint,
  p_verified_currency text
) returns void
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare v_payment public.payments%rowtype;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'forbidden'; end if;
  if p_provider_transaction_id is null or length(p_provider_transaction_id) = 0
     or length(p_provider_transaction_id) > 200 then
    raise exception 'invalid provider transaction id';
  end if;
  select * into v_payment from public.payments where id = p_payment_id for update;
  if not found then raise exception 'payment not found'; end if;
  if v_payment.provider <> p_provider
     or v_payment.provider_reference is distinct from p_provider_reference
     or v_payment.amount_minor <> p_verified_amount_minor
     or v_payment.currency <> p_verified_currency then
    raise exception 'verified payment details do not match intent';
  end if;
  if v_payment.state = 'paid' then
    if v_payment.provider_transaction_id = p_provider_transaction_id then return; end if;
    raise exception 'payment already settled with another transaction';
  end if;
  if v_payment.state <> 'pending' then raise exception 'payment is not payable'; end if;
  if exists(select 1 from public.payments p
            where p.provider = p_provider
              and p.provider_transaction_id = p_provider_transaction_id
              and p.id <> p_payment_id) then
    raise exception 'provider transaction already used';
  end if;

  update public.payments
  set state = 'paid', provider_transaction_id = p_provider_transaction_id, verified_at = now()
  where id = p_payment_id;
  update public.orders set payment_state = 'paid'
  where id = v_payment.order_id and restaurant_id = v_payment.restaurant_id;
end;
$$;

revoke all on function public.create_payment_intent(uuid, text) from public, anon;
revoke all on function public.attach_payment_provider_reference(uuid, text) from public, anon;
revoke all on function public.find_payment_by_provider_reference(text, text) from public, anon, authenticated;
revoke all on function public.settle_verified_payment(uuid, text, text, text, bigint, text) from public, anon, authenticated;
grant execute on function public.create_payment_intent(uuid, text) to authenticated;
grant execute on function public.attach_payment_provider_reference(uuid, text) to authenticated;
grant execute on function public.find_payment_by_provider_reference(text, text) to service_role;
grant execute on function public.settle_verified_payment(uuid, text, text, text, bigint, text) to service_role;

-- Inventory and service-request feature tables are added in later schema-port migrations.
