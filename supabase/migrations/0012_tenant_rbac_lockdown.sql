-- Phase 5: enforce least-privilege access at the database boundary.
-- Earlier baseline policies granted every active restaurant member broad
-- FOR ALL access to core tables. Application checks alone are insufficient:
-- a signed-in client can call Supabase directly, so core writes are now denied
-- unless a dedicated, role-checked RPC is used.

create or replace function public.is_restaurant_manager(target_restaurant uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.restaurant_memberships m
    where m.restaurant_id = target_restaurant
      and m.user_id = auth.uid()
      and m.is_active = true
      and m.role in ('owner', 'manager')
  );
$$;
revoke all on function public.is_restaurant_manager(uuid) from public, anon;
grant execute on function public.is_restaurant_manager(uuid) to authenticated;

-- Remove broad member-write policies from the core tenant tables.
drop policy if exists "tenant tables all" on public.restaurant_tables;
drop policy if exists "tenant categories all" on public.menu_categories;
drop policy if exists "tenant menu items all" on public.menu_items;
drop policy if exists "tenant sessions all" on public.table_sessions;
drop policy if exists "tenant orders all" on public.orders;
drop policy if exists "tenant order items all" on public.order_items;
drop policy if exists "tenant payments all" on public.payments;
drop policy if exists "tenant audit read" on public.audit_logs;

-- All active restaurant members may read operational data for their tenant.
create policy "tenant tables read" on public.restaurant_tables
  for select to authenticated using (public.is_restaurant_member(restaurant_id));
create policy "tenant categories read" on public.menu_categories
  for select to authenticated using (public.is_restaurant_member(restaurant_id));
create policy "tenant menu items read" on public.menu_items
  for select to authenticated using (public.is_restaurant_member(restaurant_id));
create policy "tenant sessions read" on public.table_sessions
  for select to authenticated using (public.is_restaurant_member(restaurant_id));
create policy "tenant orders read" on public.orders
  for select to authenticated using (public.is_restaurant_member(restaurant_id));
create policy "tenant order items read" on public.order_items
  for select to authenticated using (public.is_restaurant_member(restaurant_id));

-- Financial and audit records are restricted to owners/managers.
create policy "tenant payments manager read" on public.payments
  for select to authenticated using (public.is_restaurant_manager(restaurant_id));
create policy "tenant audit manager read" on public.audit_logs
  for select to authenticated using (public.is_restaurant_manager(restaurant_id));

-- Core data is read-only through direct client table access. Mutations must go
-- through the narrowly scoped RPCs that validate role, tenant and state.
revoke insert, update, delete, truncate, references, trigger
  on public.restaurant_tables, public.menu_categories, public.menu_items,
     public.table_sessions, public.orders, public.order_items, public.payments,
     public.audit_logs, public.restaurants, public.restaurant_memberships
  from anon, authenticated;

grant select on public.restaurants, public.restaurant_memberships,
  public.restaurant_tables, public.menu_categories, public.menu_items,
  public.table_sessions, public.orders, public.order_items,
  public.payments, public.audit_logs to authenticated;

-- Memberships remain self-readable only; no client may alter membership roles.
revoke insert, update, delete on public.restaurant_memberships from anon, authenticated;

comment on function public.is_restaurant_manager(uuid) is
  'True only for an active owner/manager membership in the supplied restaurant.';
