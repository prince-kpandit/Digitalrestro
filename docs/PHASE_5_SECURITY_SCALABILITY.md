# Phase 5 — Security and scalability audit

## Database access-control finding

The earlier baseline migration created `FOR ALL` RLS policies on several core
restaurant tables using `is_restaurant_member()`. That helper accepts any
active member, so database access was broader than the role checks performed
by some application routes. A user with a valid authenticated session could
attempt direct Supabase writes instead of using the application API.

## Implemented mitigation — migration 0012

- Replaces broad member `FOR ALL` policies with tenant-scoped read policies.
- Restricts payment and audit-log reads to active owners/managers.
- Revokes direct client-side mutations on core restaurant, membership, order,
  payment, session and audit tables.
- Adds a fixed-search-path `SECURITY DEFINER` helper that checks active
  owner/manager membership.
- Leaves controlled state changes to the existing role-checked RPCs and
  server-side service-role flows.

## Required deployment sequence

1. Apply migrations `0001` through `0012` to a disposable Supabase project.
2. Verify each supported role (owner, manager, staff, kitchen) against at
   least two restaurants and confirm cross-tenant reads/writes are denied.
3. Verify menu/table administration and QR rotation through supported APIs.
4. Verify staff service requests, kitchen transitions, inventory movements,
   recipe deduction and payment callbacks still work after the grants change.
5. Run payment provider sandbox tests and concurrent callback/replay tests.
6. Run load tests with realistic database connection limits and Redis enabled.
7. Perform an encrypted backup restore drill and record recovery time.

## Scalability controls to configure outside the code

- Use a managed Redis/Upstash REST instance and configure the canonical proxy
  client-IP header; public/payment routes fail closed when rate limiting is
  unavailable in production.
- Use Supabase connection pooling and monitor pool saturation, query latency,
  lock waits, CPU and storage.
- Configure hosting autoscaling and request/concurrency limits; autoscaling
  does not remove database bottlenecks.
- Alert on elevated 5xx, payment verification failures, cron backlog, backup
  age, restore failures and Redis errors.

## Validation status

Static migration invariant tests are included. They do not execute PostgreSQL,
prove live RLS behavior, validate provider credentials, or constitute a load
or disaster-recovery test. Apply migration 0012 in staging and run the role
matrix before production. Review whether any deployment-specific workflow
requires direct writes to the tables whose client mutations are revoked.
