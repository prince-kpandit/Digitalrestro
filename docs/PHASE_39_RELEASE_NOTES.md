# Smart Dine AI v1.0 — Phase 39 release notes

## Scope delivered
- Email-only communication scope enforced; Twilio/SMS/WhatsApp and phone OTP code paths removed from the active app.
- Customer order Realtime subscription retained.
- Public table reservation form and rate-limited reservation API added.
- PostgreSQL table allocation serialized per restaurant/local day and prevents overlapping pending/confirmed bookings for the same table.
- Owner/manager reservation management screen and status transition RPC added.
- Reservation status emails are enqueued and handled by the existing email-only notification worker.

## Required environment
- Existing Supabase server URL/keys and Upstash rate-limit configuration.
- `RESEND_API_KEY`, `NOTIFICATION_FROM_EMAIL`, and `CRON_SECRET` for email delivery/worker operation.
- No Twilio SID, Auth Token, Verify SID, SMS sender, or WhatsApp sender is required or used.

## Migrations
Apply all migrations in numeric order through `0031_table_reservations.sql`.
- `0030_email_only_disable_phone_channels.sql`
- `0031_table_reservations.sql`

## Verification performed locally
- `npm test`: 178/178 passing.
- Shell script syntax: passing.
- Active migrations: 31 contiguous files, 0001–0031.
- `npm run final:validate`: repository tests and shell/migration checks pass, but release validation exits blocked because `package-lock.json` and `node_modules` are absent; lint, typecheck and Next.js production build are skipped.
- ZIP archive integrity checked after packaging.

## Not verified
No live Supabase migration, PostgreSQL concurrency/RLS test, Resend delivery test, browser E2E test, load test, or production deployment was performed. Do not describe this build as production-ready until those checks are completed.

## Known reservation limitations
- Table booking duration is fixed at two hours.
- Reservations can be made 30 minutes to 90 days ahead.
- Existing restaurant tables and capacities must be configured.
- Opening hours are not yet enforced.
- Guest email supplied in the form is not independently verified by this booking flow.
- No deposits or online reservation payments are collected.
