# Phase 49 — Operational Monitoring & Daily Email Digest

## Included
- A service-role-only `get_daily_operational_digest` RPC scoped to one restaurant and its local report date.
- Daily digest metrics for paid revenue, paid/unpaid/cancelled orders, cash vs. Pay at Counter collections, open low-stock alerts, and reservation counts.
- The existing authenticated cron notification worker now includes these metrics in the daily report email.
- Revenue includes only staff-confirmed paid orders; customer payment preference never counts as payment.
- Existing idempotent daily-report outbox enqueueing, retry handling, delivery audit, and recipient preferences remain in place.

## Configuration / operation
- Apply migration `0041_operational_digest_monitoring.sql` before enabling the daily report worker.
- Configure `CRON_SECRET` (at least 32 characters), `RESEND_API_KEY`, and `NOTIFICATION_FROM_EMAIL` in the hosting environment; never commit them.
- Schedule an authenticated POST to `/api/cron/notifications` daily. Existing worker also processes pending transactional and opted-in marketing email jobs.
- Enable `email_enabled`, `daily_report_enabled`, and at least one restaurant email recipient in manager notification settings.
- Email delivery is external and is not exercised by repository tests.

## Explicit exclusions
- No SMS, WhatsApp, phone OTP, phone verification, or Twilio.
- No automatic payments; Cash and Pay at Counter remain the only customer payment choices.
- No automatic payment-state changes or stock changes from the digest.

## Validation limits
Repository tests and static checks do not prove live PostgreSQL behavior, Resend delivery, cron scheduling, or production build. Apply and test the migration in staging before production rollout.
