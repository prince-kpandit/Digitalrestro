-- Phase 34: authenticated customer profiles, order history, favorites and loyalty.
create table public.customer_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '' check (length(display_name) <= 80),
  phone text not null default '' check (length(phone) <= 24),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.orders add column customer_id uuid references public.customer_profiles(user_id) on delete set null;
create index orders_customer_history_idx on public.orders(customer_id, created_at desc) where customer_id is not null;

create table public.customer_favorites (
  customer_id uuid not null references public.customer_profiles(user_id) on delete cascade,
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  menu_item_id uuid not null,
  created_at timestamptz not null default now(),
  primary key(customer_id, restaurant_id, menu_item_id),
  foreign key(menu_item_id, restaurant_id) references public.menu_items(id, restaurant_id) on delete cascade
);

create table public.loyalty_rewards (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  title text not null check(length(trim(title)) between 3 and 80),
  description text not null default '' check(length(description) <= 300),
  points_cost integer not null check(points_cost between 1 and 1000000),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique(id, restaurant_id)
);

create table public.loyalty_transactions (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customer_profiles(user_id) on delete cascade,
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  order_id uuid,
  reward_id uuid,
  entry_type text not null check(entry_type in ('earned','redeemed','adjustment')),
  points integer not null check(points <> 0),
  description text not null default '' check(length(description) <= 200),
  created_at timestamptz not null default now(),
  foreign key(order_id, restaurant_id) references public.orders(id, restaurant_id),
  foreign key(reward_id, restaurant_id) references public.loyalty_rewards(id, restaurant_id),
  unique(order_id, entry_type)
);
create index loyalty_transactions_customer_idx on public.loyalty_transactions(customer_id, restaurant_id, created_at desc);

alter table public.customer_profiles enable row level security;
alter table public.customer_favorites enable row level security;
alter table public.loyalty_rewards enable row level security;
alter table public.loyalty_transactions enable row level security;

create policy customer_profile_self on public.customer_profiles for all to authenticated
  using(user_id = auth.uid()) with check(user_id = auth.uid());
create policy customer_favorites_self on public.customer_favorites for all to authenticated
  using(customer_id = auth.uid()) with check(customer_id = auth.uid());
create policy loyalty_rewards_customer_read on public.loyalty_rewards for select to authenticated
  using(is_active = true);
create policy loyalty_rewards_manager_manage on public.loyalty_rewards for all to authenticated
  using(exists(select 1 from public.restaurant_memberships m where m.restaurant_id = loyalty_rewards.restaurant_id and m.user_id = auth.uid() and m.is_active and m.role in ('owner','manager')))
  with check(exists(select 1 from public.restaurant_memberships m where m.restaurant_id = loyalty_rewards.restaurant_id and m.user_id = auth.uid() and m.is_active and m.role in ('owner','manager')));
create policy loyalty_transactions_self_read on public.loyalty_transactions for select to authenticated
  using(customer_id = auth.uid());
create policy loyalty_transactions_manager_read on public.loyalty_transactions for select to authenticated
  using(exists(select 1 from public.restaurant_memberships m where m.restaurant_id = loyalty_transactions.restaurant_id and m.user_id = auth.uid() and m.is_active and m.role in ('owner','manager')));

create policy customer_orders_history_read on public.orders for select to authenticated using(customer_id = auth.uid());
create policy customer_order_items_history_read on public.order_items for select to authenticated
  using(exists(select 1 from public.orders o where o.id = order_items.order_id and o.restaurant_id = order_items.restaurant_id and o.customer_id = auth.uid()));

create or replace function public.customer_claim_order(p_slug text, p_qr_token text, p_order_id uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_customer uuid := auth.uid(); v_restaurant uuid; v_table uuid; v_claimed uuid;
begin
  if v_customer is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if p_slug is null or length(p_slug) not between 1 and 80 or p_qr_token is null or length(p_qr_token) <> 48 or p_order_id is null then
    raise exception 'Invalid claim request' using errcode='22023';
  end if;
  select r.id, t.id into v_restaurant, v_table from public.restaurants r join public.restaurant_tables t on t.restaurant_id=r.id
    where r.slug=lower(p_slug) and t.public_qr_token=p_qr_token;
  if v_restaurant is null then raise exception 'Order not found' using errcode='P0002'; end if;
  insert into public.customer_profiles(user_id) values(v_customer) on conflict(user_id) do nothing;
  update public.orders set customer_id=v_customer where id=p_order_id and restaurant_id=v_restaurant and table_id=v_table and customer_id is null returning customer_id into v_claimed;
  if v_claimed is null then
    if exists(select 1 from public.orders where id=p_order_id and restaurant_id=v_restaurant and table_id=v_table and customer_id=v_customer) then
      return jsonb_build_object('success',true,'already_claimed',true);
    end if;
    raise exception 'Order cannot be claimed' using errcode='42501';
  end if;
  return jsonb_build_object('success',true,'already_claimed',false);
end; $$;

-- Award one point per NPR 100 only after the order is both served and paid.
create or replace function public.award_customer_order_points()
returns trigger language plpgsql security definer set search_path=public, pg_temp as $$
declare v_points integer;
begin
  if new.customer_id is not null and new.state in ('served','closed') and new.payment_state='paid'
     and (old.state is distinct from new.state or old.payment_state is distinct from new.payment_state or old.customer_id is distinct from new.customer_id) then
    v_points := floor(new.total_minor::numeric / 10000)::integer;
    if v_points > 0 then
      insert into public.loyalty_transactions(customer_id,restaurant_id,order_id,entry_type,points,description)
      values(new.customer_id,new.restaurant_id,new.id,'earned',v_points,'Order reward: 1 point per NPR 100')
      on conflict(order_id,entry_type) do nothing;
    end if;
  end if;
  return new;
end; $$;
create trigger orders_award_customer_points after update on public.orders
for each row execute function public.award_customer_order_points();

create or replace function public.customer_redeem_loyalty_reward(p_reward_id uuid)
returns jsonb language plpgsql security definer set search_path=public, pg_temp as $$
declare v_customer uuid:=auth.uid(); v_reward public.loyalty_rewards%rowtype; v_balance integer; v_redeem_id uuid;
begin
  if v_customer is null then raise exception 'Authentication required' using errcode='42501'; end if;
  select * into v_reward from public.loyalty_rewards where id=p_reward_id and is_active=true for update;
  if not found then raise exception 'Reward unavailable' using errcode='P0002'; end if;
  select coalesce(sum(points),0)::integer into v_balance from public.loyalty_transactions where customer_id=v_customer and restaurant_id=v_reward.restaurant_id;
  if v_balance < v_reward.points_cost then raise exception 'Insufficient loyalty points' using errcode='22023'; end if;
  insert into public.loyalty_transactions(customer_id,restaurant_id,reward_id,entry_type,points,description)
  values(v_customer,v_reward.restaurant_id,v_reward.id,'redeemed',-v_reward.points_cost,'Redeemed: '||v_reward.title) returning id into v_redeem_id;
  return jsonb_build_object('success',true,'redemption_id',v_redeem_id,'points_remaining',v_balance-v_reward.points_cost);
end; $$;

revoke all on function public.customer_claim_order(text,text,uuid) from public;
grant execute on function public.customer_claim_order(text,text,uuid) to authenticated;
revoke all on function public.customer_redeem_loyalty_reward(uuid) from public;
grant execute on function public.customer_redeem_loyalty_reward(uuid) to authenticated;
revoke all on function public.award_customer_order_points() from public, anon, authenticated;
revoke insert, update, delete on public.loyalty_transactions from anon, authenticated;
comment on table public.loyalty_transactions is 'Append-only customer points ledger; points are earned only after paid and served orders.';

-- Customer menu-item reads are limited to items they explicitly saved as favorites.
create policy customer_favorite_menu_item_read on public.menu_items for select to authenticated
  using(exists(select 1 from public.customer_favorites f where f.customer_id=auth.uid() and f.restaurant_id=menu_items.restaurant_id and f.menu_item_id=menu_items.id));
