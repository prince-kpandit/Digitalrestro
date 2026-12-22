# Phase 39 — Table Reservations

## Implemented in repository
- Public reservation form at `/r/[slug]/reserve`, linked from the QR menu.
- Rate-limited public reservation API with strict payload validation.
- Reservations allocate an existing restaurant table whose capacity fits the party.
- Each reservation blocks a two-hour interval.
- Allocation is serialized by restaurant and local reservation date with a PostgreSQL advisory transaction lock, and the candidate table row is locked during allocation.
- Pending and confirmed reservations prevent overlapping allocations.
- Owner/manager dashboard at `/owner/reservations` can confirm, reject, cancel or complete reservations.
- Tenant RLS for reservation reads; status changes use an authenticated security-definer RPC that checks active owner/manager membership.
- Reservation status email jobs are queued in the existing outbox and delivered only through the email provider.
- No reservation deposit or online payment is collected. Cash/counter-only QR order payment policy is unchanged.

## Database
Apply migrations in order through `0031_table_reservations.sql`. Migration `0030_email_only_disable_phone_channels.sql` removes phone verification/SMS/WhatsApp customer fields and disables legacy restaurant phone channels. Migration `0031_table_reservations.sql` creates the reservation table and RPCs.

## Operational caveats
- Live Supabase/PostgreSQL concurrency and RLS tests have not been run in this environment.
- Email delivery requires `RESEND_API_KEY`, `NOTIFICATION_FROM_EMAIL`, and the existing authenticated notification cron worker.
- Restaurant opening-hour enforcement, configurable reservation duration, guest self-service cancellation, deposits, and calendar integrations are not included yet.
- Table availability is derived from existing `restaurant_tables`; restaurants must configure tables and capacities first.
- Reservations are pending until an owner/manager confirms them. A submitted email address is not independently verified by this guest booking form.
