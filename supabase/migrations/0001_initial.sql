-- SMART DINE AI: initial tenant-aware schema.
create extension if not exists pgcrypto;

create type public.member_role as enum ('owner','manager','kitchen','staff');
create type public.table_state as enum ('available','occupied','ordering','preparing','ready','billing');
create type public.order_state as enum ('placed','accepted','preparing','ready','served','cancelled','closed');
create type public.payment_state as enum ('unpaid','pending','paid','failed','refunded');

create table public.restaurants (
 id uuid primary key default gen_random_uuid(),
 name text not null,
 slug text not null unique,
 logo_url text,
 cover_url text,
 primary_color text not null default '#D9B66F',
 secondary_color text not null default '#101114',
 timezone text not null default 'Asia/Kathmandu',
 created_at timestamptz not null default now()
);

create table public.restaurant_memberships (
 id uuid primary key default gen_random_uuid(),
 restaurant_id uuid not null references public.restaurants(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 role public.member_role not null,
 is_active boolean not null default true,
 permissions jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now(),
 unique(restaurant_id,user_id)
);
create index memberships_user_idx on public.restaurant_memberships(user_id);

create table public.restaurant_tables (
 id uuid primary key default gen_random_uuid(),
 restaurant_id uuid not null references public.restaurants(id) on delete cascade,
 table_code text not null,
 display_name text not null,
 capacity int not null default 2 check(capacity > 0),
 state public.table_state not null default 'available',
 unique(restaurant_id,table_code),
 unique(id,restaurant_id)
);

create table public.menu_categories (
 id uuid primary key default gen_random_uuid(),
 restaurant_id uuid not null references public.restaurants(id) on delete cascade,
 name text not null,
 sort_order int not null default 0,
 is_active boolean not null default true,
 unique(id,restaurant_id)
);
create table public.menu_items (
 id uuid primary key default gen_random_uuid(),
 restaurant_id uuid not null references public.restaurants(id) on delete cascade,
 category_id uuid not null,
 name text not null,
 description text,
 image_url text,
 price_minor bigint not null check(price_minor >= 0),
 currency char(3) not null default 'NPR',
 is_available boolean not null default true,
 created_at timestamptz not null default now(),
 foreign key(category_id,restaurant_id) references public.menu_categories(id,restaurant_id),
 constraint menu_items_id_restaurant_unique unique(id,restaurant_id)
);
create index menu_items_tenant_available_idx on public.menu_items(restaurant_id,is_available);

-- A permanent QR resolves to a table. Physical-presence verification is a separate challenge.
create table public.table_sessions (
 id uuid primary key default gen_random_uuid(),
 restaurant_id uuid not null references public.restaurants(id) on delete cascade,
 table_id uuid not null,
 status text not null default 'pending_verification' check(status in ('pending_verification','active','closed','expired')),
 verification_method text,
 verified_at timestamptz,
 expires_at timestamptz,
 created_at timestamptz not null default now(),
 foreign key(table_id,restaurant_id) references public.restaurant_tables(id,restaurant_id),
 constraint table_sessions_id_restaurant_unique unique(id,restaurant_id)
);
create index table_sessions_active_idx on public.table_sessions(restaurant_id,table_id,status);

create table public.orders (
 id uuid primary key default gen_random_uuid(),
 restaurant_id uuid not null references public.restaurants(id) on delete cascade,
 table_id uuid not null,
 session_id uuid not null,
 state public.order_state not null default 'placed',
 payment_state public.payment_state not null default 'unpaid',
 idempotency_key text not null,
 subtotal_minor bigint not null default 0 check(subtotal_minor >= 0),
 tax_minor bigint not null default 0 check(tax_minor >= 0),
 total_minor bigint not null default 0 check(total_minor >= 0),
 currency char(3) not null default 'NPR',
 created_at timestamptz not null default now(),
 unique(restaurant_id,idempotency_key),
 constraint orders_id_restaurant_unique unique(id,restaurant_id),
 foreign key(table_id,restaurant_id) references public.restaurant_tables(id,restaurant_id),
 foreign key(session_id,restaurant_id) references public.table_sessions(id,restaurant_id)
);
create index orders_tenant_created_idx on public.orders(restaurant_id,created_at desc);
create index orders_kitchen_queue_idx on public.orders(restaurant_id,state,created_at);

create table public.order_items (
 id uuid primary key default gen_random_uuid(),
 restaurant_id uuid not null references public.restaurants(id) on delete cascade,
 order_id uuid not null references public.orders(id) on delete cascade,
 menu_item_id uuid not null references public.menu_items(id),
 item_name_snapshot text not null,
 quantity int not null check(quantity between 1 and 99),
 unit_price_minor bigint not null check(unit_price_minor >= 0),
 notes text,
 foreign key(order_id,restaurant_id) references public.orders(id,restaurant_id),
 foreign key(menu_item_id,restaurant_id) references public.menu_items(id,restaurant_id)
);

create table public.payments (
 id uuid primary key default gen_random_uuid(),
 restaurant_id uuid not null references public.restaurants(id) on delete cascade,
 order_id uuid not null,
 provider text not null,
 provider_reference text,
 state public.payment_state not null default 'pending',
 amount_minor bigint not null check(amount_minor >= 0),
 currency char(3) not null default 'NPR',
 idempotency_key text not null,
 verified_at timestamptz,
 created_at timestamptz not null default now(),
 unique(restaurant_id,idempotency_key),
 foreign key(order_id,restaurant_id) references public.orders(id,restaurant_id)
);

create table public.audit_logs (
 id bigserial primary key,
 restaurant_id uuid not null references public.restaurants(id) on delete cascade,
 actor_user_id uuid references auth.users(id),
 action text not null,
 target_type text,
 target_id uuid,
 metadata jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now()
);

-- Membership check function. SECURITY DEFINER is narrowly scoped and has fixed search_path.
create or replace function public.is_restaurant_member(target_restaurant uuid)
returns boolean language sql stable security definer set search_path=public,pg_temp as $$
 select exists(select 1 from public.restaurant_memberships m
  where m.restaurant_id=target_restaurant and m.user_id=auth.uid() and m.is_active=true);
$$;
revoke all on function public.is_restaurant_member(uuid) from public;
grant execute on function public.is_restaurant_member(uuid) to authenticated;

alter table public.restaurants enable row level security;
alter table public.restaurant_memberships enable row level security;
alter table public.restaurant_tables enable row level security;
alter table public.menu_categories enable row level security;
alter table public.menu_items enable row level security;
alter table public.table_sessions enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.payments enable row level security;
alter table public.audit_logs enable row level security;

-- Memberships can only be read by their own user. Tenant-owned records are scoped by membership.
create policy "membership self read" on public.restaurant_memberships for select to authenticated using(user_id=auth.uid());
create policy "tenant restaurants read" on public.restaurants for select to authenticated using(public.is_restaurant_member(id));
create policy "tenant tables all" on public.restaurant_tables for all to authenticated using(public.is_restaurant_member(restaurant_id)) with check(public.is_restaurant_member(restaurant_id));
create policy "tenant categories all" on public.menu_categories for all to authenticated using(public.is_restaurant_member(restaurant_id)) with check(public.is_restaurant_member(restaurant_id));
create policy "tenant menu items all" on public.menu_items for all to authenticated using(public.is_restaurant_member(restaurant_id)) with check(public.is_restaurant_member(restaurant_id));
create policy "tenant sessions all" on public.table_sessions for all to authenticated using(public.is_restaurant_member(restaurant_id)) with check(public.is_restaurant_member(restaurant_id));
create policy "tenant orders all" on public.orders for all to authenticated using(public.is_restaurant_member(restaurant_id)) with check(public.is_restaurant_member(restaurant_id));
create policy "tenant order items all" on public.order_items for all to authenticated using(public.is_restaurant_member(restaurant_id)) with check(public.is_restaurant_member(restaurant_id));
create policy "tenant payments all" on public.payments for all to authenticated using(public.is_restaurant_member(restaurant_id)) with check(public.is_restaurant_member(restaurant_id));
create policy "tenant audit read" on public.audit_logs for select to authenticated using(public.is_restaurant_member(restaurant_id));

-- NOTE: Public customer menu/order access must be added through narrowly scoped RPCs or server routes.
-- Do not grant anonymous users broad SELECT/INSERT policies on tenant tables.
