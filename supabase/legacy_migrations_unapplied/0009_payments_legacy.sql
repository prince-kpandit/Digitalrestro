-- v0.8 payment ledger. Amounts are integer paisa; provider secrets never live here.
create table if not exists public.payments (
 id uuid primary key default gen_random_uuid(),
 restaurant_id uuid not null references public.restaurants(id) on delete cascade,
 order_id uuid not null references public.orders(id) on delete restrict,
 provider text not null check(provider in ('cash','esewa','khalti')),
 status text not null default 'initiated' check(status in ('initiated','pending','paid','failed','refunded')),
 amount_paisa bigint not null check(amount_paisa > 0),
 provider_reference text,
 provider_transaction_id text,
 idempotency_key text not null,
 created_by uuid,
 verified_at timestamptz,
 created_at timestamptz not null default now(),
 unique(restaurant_id,idempotency_key),
 unique(provider,provider_reference)
);
create index if not exists payments_tenant_order on public.payments(restaurant_id,order_id,created_at desc);
alter table public.payments enable row level security;
drop policy if exists payments_member_read on public.payments;
create policy payments_member_read on public.payments for select to authenticated using (
 exists(select 1 from public.restaurant_members m where m.restaurant_id=payments.restaurant_id and m.user_id=auth.uid())
);

create or replace function public.create_payment_intent(p_order_id uuid,p_provider text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_user uuid:=auth.uid(); v_restaurant uuid; v_role text; v_amount bigint; v_payment uuid; v_key text;
begin
 if v_user is null then raise exception 'unauthorized'; end if;
 if p_provider not in ('esewa','khalti') then raise exception 'unsupported provider'; end if;
 select restaurant_id,role into v_restaurant,v_role from public.restaurant_members where user_id=v_user limit 1;
 if v_restaurant is null then raise exception 'membership required'; end if;
 select coalesce(sum(quantity*unit_price),0)::bigint into v_amount
 from public.order_items where order_id=p_order_id;
 if v_amount<=0 then raise exception 'order has no payable items'; end if;
 if not exists(select 1 from public.orders where id=p_order_id and restaurant_id=v_restaurant and status not in ('paid','cancelled','rejected')) then raise exception 'order unavailable'; end if;
 v_key:=p_provider||':'||p_order_id::text;
 insert into public.payments(restaurant_id,order_id,provider,status,amount_paisa,idempotency_key,created_by)
 values(v_restaurant,p_order_id,p_provider,'initiated',v_amount,v_key,v_user)
 on conflict(restaurant_id,idempotency_key) do update set idempotency_key=excluded.idempotency_key
 returning id into v_payment;
 return jsonb_build_object('payment_id',v_payment,'amount_paisa',v_amount);
end $$;

create or replace function public.attach_payment_provider_reference(p_payment_id uuid,p_provider_reference text)
returns void language plpgsql security definer set search_path=public as $$
begin
 update public.payments set provider_reference=p_provider_reference,status='pending'
 where id=p_payment_id and exists(select 1 from public.restaurant_members m where m.restaurant_id=payments.restaurant_id and m.user_id=auth.uid());
 if not found then raise exception 'payment not found or forbidden'; end if;
end $$;

create or replace function public.find_payment_by_provider_reference(p_provider text,p_provider_reference text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_payment public.payments%rowtype;
begin
 select * into v_payment from public.payments where provider=p_provider and provider_reference=p_provider_reference;
 if not found then raise exception 'payment not found'; end if;
 if not exists(select 1 from public.restaurant_members m where m.restaurant_id=v_payment.restaurant_id and m.user_id=auth.uid()) then
   -- Provider callback may be unauthenticated; caller still performs provider verification.
   -- Restrict lookup to exact unguessable provider reference and return minimal fields.
   if p_provider_reference is null or length(p_provider_reference)<12 then raise exception 'forbidden'; end if;
 end if;
 return jsonb_build_object('payment_id',v_payment.id,'amount_paisa',v_payment.amount_paisa,'status',v_payment.status);
end $$;

create or replace function public.settle_verified_payment(p_payment_id uuid,p_provider_reference text,p_provider_transaction_id text)
returns void language plpgsql security definer set search_path=public as $$
declare v_payment public.payments%rowtype;
begin
 select * into v_payment from public.payments where id=p_payment_id for update;
 if not found or v_payment.provider_reference<>p_provider_reference then raise exception 'payment reference mismatch'; end if;
 if v_payment.status='paid' then return; end if;
 if v_payment.status not in ('initiated','pending') then raise exception 'payment not payable'; end if;
 update public.payments set status='paid',provider_transaction_id=p_provider_transaction_id,verified_at=now() where id=p_payment_id;
 -- Do not mark the order completed or release the table here. Payment and service completion are separate.
end $$;

revoke all on function public.create_payment_intent(uuid,text) from public;
revoke all on function public.attach_payment_provider_reference(uuid,text) from public;
revoke all on function public.find_payment_by_provider_reference(text,text) from public;
revoke all on function public.settle_verified_payment(uuid,text,text) from public;
grant execute on function public.create_payment_intent(uuid,text) to authenticated;
grant execute on function public.attach_payment_provider_reference(uuid,text) to authenticated;
grant execute on function public.find_payment_by_provider_reference(text,text) to authenticated;
grant execute on function public.settle_verified_payment(uuid,text,text) to authenticated;
