-- Phase 46: configurable loyalty membership tiers based on lifetime earned points.
create table public.loyalty_membership_tiers (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  name text not null check (length(trim(name)) between 2 and 40),
  description text not null default '' check (length(description) <= 240),
  min_lifetime_points integer not null check (min_lifetime_points between 0 and 100000000),
  sort_order integer not null default 0 check (sort_order between 0 and 1000),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (restaurant_id, name),
  unique (id, restaurant_id)
);
create index loyalty_tiers_threshold_idx on public.loyalty_membership_tiers(restaurant_id, min_lifetime_points desc) where is_active;
alter table public.loyalty_membership_tiers enable row level security;
create policy loyalty_tiers_customer_read on public.loyalty_membership_tiers for select to authenticated using (is_active);
create policy loyalty_tiers_manager_manage on public.loyalty_membership_tiers for all to authenticated
  using (exists(select 1 from public.restaurant_memberships m where m.restaurant_id=loyalty_membership_tiers.restaurant_id and m.user_id=auth.uid() and m.is_active and m.role in ('owner','manager')))
  with check (exists(select 1 from public.restaurant_memberships m where m.restaurant_id=loyalty_membership_tiers.restaurant_id and m.user_id=auth.uid() and m.is_active and m.role in ('owner','manager')));
comment on table public.loyalty_membership_tiers is 'Restaurant-configured membership tiers; tier is derived from lifetime earned points, not current spendable balance.';
