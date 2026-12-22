# Phase 15 — Performance and scalability safeguards

## Source changes

- The Supabase service-role client is reused within a warm Node.js process instead of being recreated on every API invocation. Rotate credentials by deploying/restarting instances so old warm processes are retired.
- The Upstash rate limiter now increments and sets the first-hit expiry in one Redis Lua operation. This removes the gap between separate `INCR` and `EXPIRE` commands that could otherwise leave a counter without a TTL.
- A k6 staging smoke/load profile measures liveness latency, request failures, and authenticated dependency-probe behavior. The wrapper refuses to run unless the target uses HTTPS, explicit operator consent is set, and its exact hostname is allow-listed.

## Run a controlled staging test

1. Install k6 on a dedicated load-test runner.
2. Confirm the target is an owned staging deployment, not production, and that the test window is approved.
3. Set `TARGET_URL=https://staging.example.com`, `LOAD_TEST_ALLOWED_HOSTS=staging.example.com`, and `ALLOW_LOAD_TEST=true`.
4. Optionally set `HEALTHCHECK_TOKEN` to exercise the dependency probe periodically. Keep it in the runner's secret store.
5. Tune `START_VUS`, `TARGET_VUS`, `RAMP_DURATION`, and `HOLD_DURATION` to the staging capacity and approved test plan.
6. Run `npm run loadtest` and review p95/p99 latency, errors, server metrics, database pool saturation, and Redis latency together.

The default profile is deliberately small (10 virtual users). Increase gradually only after confirming staging resource limits and monitoring. Do not run against production or third-party hosts.

## Interpretation and limitations

- The k6 profile exercises read-only health routes; it does not simulate real QR ordering, payment callbacks, kitchen updates, or database write contention.
- The source-level client reuse and atomic rate-limit changes do not prove a specific throughput or uptime level.
- Run `npm ci`, lint, typecheck, production build, live Redis rate-limit tests, staging API load tests, DB query-plan review, tenant/RLS tests, and payment sandbox tests before release approval.
- No live performance result is claimed by this repository change. Record test environment, deployment commit, VU stages, duration, p50/p95/p99, error rate, CPU/memory, DB connections, and Redis latency in the release evidence.
