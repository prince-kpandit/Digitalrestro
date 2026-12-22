-- Smart Dine AI: read-only post-migration security verification.
-- Run against a staging Supabase database AFTER all active migrations (currently 0001-0041).
-- This script makes no data changes; it raises an exception on a failed invariant.

do $$
declare
  t text;
  fn text;
  core_tables text[] := array[
    'restaurants', 'restaurant_memberships', 'restaurant_tables',
    'menu_categories', 'menu_items', 'table_sessions', 'orders',
    'order_items', 'payments', 'audit_logs'
  ];
begin
  -- Core tenant tables must have RLS enabled and no direct client writes.
  foreach t in array core_tables loop
    if not exists (
      select 1 from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = t and c.relrowsecurity
    ) then
      raise exception 'RLS is not enabled on public.%', t;
    end if;
    if has_table_privilege('anon', format('public.%I', t), 'INSERT')
       or has_table_privilege('anon', format('public.%I', t), 'UPDATE')
       or has_table_privilege('anon', format('public.%I', t), 'DELETE') then
      raise exception 'anon has direct write privilege on public.%', t;
    end if;
    if has_table_privilege('authenticated', format('public.%I', t), 'INSERT')
       or has_table_privilege('authenticated', format('public.%I', t), 'UPDATE')
       or has_table_privilege('authenticated', format('public.%I', t), 'DELETE') then
      raise exception 'authenticated has direct write privilege on public.%', t;
    end if;
  end loop;

  -- Every public table carrying a restaurant_id tenant key must have RLS enabled.
  -- This catalog-driven check automatically covers tenant tables added by later migrations.
  for t in
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind in ('r', 'p')
      and exists (
        select 1 from pg_attribute a
        where a.attrelid = c.oid
          and a.attname = 'restaurant_id'
          and a.attnum > 0
          and not a.attisdropped
      )
  loop
    if not exists (
      select 1 from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = t and c.relrowsecurity
    ) then
      raise exception 'RLS is not enabled on tenant table public.%', t;
    end if;
  end loop;

  -- Sensitive public QR RPCs must be callable only by the server service role.
  foreach fn in array array[
    'public.get_public_qr_menu(text,text)',
    'public.create_public_qr_order(text,text,text,jsonb,text)',
    'public.get_public_qr_order_status(text,text,uuid)',
    'public.get_public_qr_offers(text,text)',
    'public.submit_public_order_review(text,text,uuid,integer,text)',
    'public.settle_verified_payment(uuid,text,text,text,bigint,text)'
  ] loop
    if has_function_privilege('anon', fn, 'EXECUTE')
       or has_function_privilege('authenticated', fn, 'EXECUTE') then
      raise exception 'client role can execute restricted RPC %', fn;
    end if;
    if not has_function_privilege('service_role', fn, 'EXECUTE') then
      raise exception 'service_role cannot execute required RPC %', fn;
    end if;
  end loop;

  -- Authenticated operational RPCs must remain callable after RBAC lockdown;
  -- their function bodies enforce tenant membership and role restrictions.
  foreach fn in array array[
    'public.create_payment_intent(uuid,text)',
    'public.attach_payment_provider_reference(uuid,text)',
    'public.transition_kitchen_order(uuid,uuid,text,text)',
    'public.update_service_request(uuid,uuid,text)',
    'public.create_inventory_item(uuid,text,text,numeric,numeric,bigint)',
    'public.record_inventory_movement(uuid,uuid,numeric,text,text)',
    'public.create_restaurant_expense(uuid,text,bigint,text)',
    'public.set_recipe_ingredient(uuid,uuid,uuid,numeric)',
    'public.rotate_table_qr_token(uuid,uuid)'
  ] loop
    if not has_function_privilege('authenticated', fn, 'EXECUTE') then
      raise exception 'authenticated cannot execute expected role-checked RPC %', fn;
    end if;
  end loop;

  if not has_function_privilege('authenticated', 'public.is_restaurant_member(uuid)', 'EXECUTE') then
    raise exception 'membership predicate is not executable by authenticated';
  end if;
  if not has_function_privilege('authenticated', 'public.is_restaurant_manager(uuid)', 'EXECUTE') then
    raise exception 'manager predicate is not executable by authenticated';
  end if;
end $$;

select 'Smart Dine AI database security invariants: PASS' as result;
