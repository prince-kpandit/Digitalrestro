# Architecture decisions

## Tenant isolation
Every tenant-owned row carries `restaurant_id`. The authenticated user's active membership determines access. RLS is mandatory defense-in-depth; API handlers must also resolve membership server-side. Never trust a browser-supplied tenant ID by itself.

## Public customer flow
Public menu reads should be exposed through a server route/RPC that accepts a restaurant slug and returns only published menu fields. Table QR resolves a permanent table identity. A separate short-lived venue challenge is required before creating an active dine-in session.

## Orders
Use a server-generated order total, never client totals. Validate current prices and availability in a transaction. Require an idempotency key unique per restaurant. Use transactional outbox/queue for kitchen events so committed orders are not lost if realtime delivery fails.

## Payments and table reset
Payment provider webhook signature + amount + currency + order reference must be verified server-side. Idempotently record provider event. Only after confirmed settlement should the bill be closed, active table session closed, and table state set to `available`. Cash payments require staff/manager confirmation and audit entry.

## Scaling
Keep app instances stateless. Use managed connection pooling, indexes, caching for public menu reads, queue workers for non-critical tasks, and WebSockets/realtime for live tickets. Autoscaling thresholds must be load-tested, not guessed.

## AI
AI assistant may recommend only menu items returned by the tenant-scoped availability query. AI cannot set prices, confirm payments, alter orders, or grant permissions. Treat customer text as untrusted input; redact personal data and apply usage limits.
