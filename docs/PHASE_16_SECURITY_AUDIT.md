# Phase 16 — Security Audit and Bounded Request Parsing

## Implemented in this phase

- Payment initiation endpoints now consume JSON request bodies as a stream with an 8 KiB hard byte limit. The limit is enforced even when `Content-Length` is missing or inaccurate; oversized bodies are cancelled before parsing.
- Invalid declared lengths, malformed JSON, and invalid UTF-8 are rejected with a client error.
- Added regression coverage for declared-size rejection, streamed-size rejection, valid JSON, malformed JSON, and both payment initiation routes.
- Re-checked the existing server-only service-role client, tenant direct-write revocations, payment settlement service-role grant, and provider transaction uniqueness guard.

## Static audit observations

- Core tenant tables are protected by RLS and direct authenticated writes are revoked in migration `0012_tenant_rbac_lockdown.sql`.
- Public QR RPC execution is routed through the application API and service role after migration `0010_production_security_hardening.sql`; do not expose the service-role key to a browser.
- Payment settlement is service-role-only, validates provider/reference/amount/currency, locks the order and payment, and uses a unique provider transaction index to prevent cross-intent replay.
- Payment initiation is authenticated and rate-limited. This phase additionally makes its body-size limit effective for chunked requests.

## Not proven by repository-only checks

This is a static/code-level audit, not a penetration test. It does not prove deployed database grants, RLS behavior against real tenant fixtures, provider credentials, webhook behavior, hosting proxy IP-header integrity, rate-limit behavior under distributed traffic, backup restorability, or production availability. Run `npm run db:security-audit` against a disposable staging database and complete the release checklist before launch.

## Release gate

Do not mark production approved until dependencies are installed from a reviewed lockfile, `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build` pass, migrations are applied and audited in staging, payment sandbox tests pass, and backup/restore plus controlled load tests are recorded.
