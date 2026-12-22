-- Read-only tenant isolation and payment concurrency audit.
-- Run only after all active migrations (currently 0001-0041) on an owned staging database.
-- This checks catalog state; it does not replace authenticated two-tenant tests.
do $$
declare
  t text;
  required_tables text[] := array[
    'restaurant_tables','menu_categories','menu_items','table_sessions',
    'orders','order_items','payments','audit_logs'
  ];
  policy_count integer;
begin
  foreach t in array required_tables loop
    select count(*) into policy_count
    from pg_policies
    where schemaname = 'public' and tablename = t
      and roles @> array['authenticated']::name[]
      and (qual ilike '%is_restaurant_member%' or qual ilike '%is_restaurant_manager%');
    if policy_count = 0 then
      raise exception 'No tenant-scoped authenticated read policy found for public.%', t;
    end if;
  end loop;

  if not exists (
    select 1 from pg_indexes
    where schemaname='public' and tablename='payments'
      and indexname='payments_provider_transaction_uidx'
      and indexdef ilike '%unique%'
  ) then
    raise exception 'Missing unique provider transaction index';
  end if;

  if has_function_privilege('anon', 'public.settle_verified_payment(uuid,text,text,text,bigint,text)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.settle_verified_payment(uuid,text,text,text,bigint,text)', 'EXECUTE') then
    raise exception 'Client role can execute payment settlement RPC';
  end if;
  if not has_function_privilege('service_role', 'public.settle_verified_payment(uuid,text,text,text,bigint,text)', 'EXECUTE') then
    raise exception 'service_role cannot execute payment settlement RPC';
  end if;
end $$;
select 'Tenant isolation catalog and payment replay controls: PASS' as result;
