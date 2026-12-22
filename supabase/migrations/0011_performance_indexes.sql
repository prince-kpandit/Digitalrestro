-- Query-path indexes for the production API. All indexes are tenant-leading so
-- common dashboard and worker queries avoid cross-tenant scans.
create index if not exists payments_provider_reference_lookup_idx
  on public.payments (provider, provider_reference)
  where provider_reference is not null;

create index if not exists payments_tenant_state_created_idx
  on public.payments (restaurant_id, state, created_at desc);

create index if not exists orders_kitchen_active_queue_idx
  on public.orders (restaurant_id, created_at asc)
  where state in ('placed', 'accepted', 'preparing', 'ready');

create index if not exists expenses_tenant_date_category_idx
  on public.restaurant_expenses (restaurant_id, expense_date desc, category);

-- Keep planner statistics useful after the migration is applied to a live DB.
analyze public.payments;
analyze public.orders;
analyze public.restaurant_expenses;
