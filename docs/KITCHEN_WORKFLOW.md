# Kitchen workflow

## State machine

- `pending` → `accepted` or `rejected`
- `accepted` → `preparing`
- `preparing` → `ready`
- `ready` → `served`

Every transition is performed server-side. The client cannot directly update the order status.

## Reliability

The transition RPC accepts an idempotency key. Retries with the same key do not perform the transition twice.

For production:
- Prefer Supabase Realtime/Postgres Changes for low-latency updates.
- Keep 10-second polling as a fallback.
- Add browser visibility handling so hidden kitchen tabs reduce polling.
- Add an offline/connection banner.
- Add metrics for order age, transition latency and failed transitions.
- Use managed database HA, PITR backups, encrypted offsite backups and tested restore procedures.
- Load-test concurrent orders and kitchen transitions before launch.

## Kitchen UX

The dashboard is intentionally high contrast and touch friendly. Recommended future additions:
- configurable sound alerts
- bump/expedite buttons
- order notes and allergy warnings
- station routing (bar, grill, momo, drinks)
- printer/KDS integrations
- per-item preparation timers
- manager override with reason
