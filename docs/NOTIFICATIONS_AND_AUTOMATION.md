# Notifications & Scheduled Automation

## Included
- Transactional outbox for order-state and low-stock events. Database triggers only enqueue; they never call external providers.
- Manager/owner notification settings for email, SMS and WhatsApp recipients. Phone numbers must use E.164 format.
- Server-only worker at `POST /api/cron/notifications`, protected by `Authorization: Bearer $CRON_SECRET`.
- Resend email adapter with bounded request timeouts. SMS/WhatsApp are disabled in the current release.
- Retry with exponential backoff, a 10-minute processing lease, and `SKIP LOCKED` claims for concurrent workers.
- Idempotent daily report queueing using the restaurant's configured timezone.

## Apply and configure
1. Apply Supabase migrations in order through `0009_notification_automation.sql`.
2. Configure `CRON_SECRET` with at least 32 random printable ASCII characters, and only the provider credentials/channels the restaurant intends to use. The worker requires `Authorization: Bearer <secret>`. Never expose these variables with a `NEXT_PUBLIC_` prefix.
3. In the manager notification settings API, save recipient lists and enable channels. Use verified/consented recipients only.
4. Configure a trusted scheduler (for example, Vercel Cron or an external cron service) to POST `/api/cron/notifications` with the bearer secret. Run at least every 2-5 minutes for operational alerts; daily reports are enqueued once per local calendar date.
5. Test using provider sandbox/test destinations before enabling real customer or staff messages.

## API
- `GET /api/manager/notifications`: read current restaurant settings.
- `PUT /api/manager/notifications`: update recipients and channel flags (owner/manager only).
- `POST /api/cron/notifications`: enqueue daily reports, claim due jobs and dispatch notifications (cron secret only).

## Operational notes
- Order-state and low-stock notifications go to configured restaurant recipients; this build does not send customer order updates because the current schema does not store verified customer contact/consent.
- Daily report email currently points managers to the analytics dashboard; it does not attach a PDF or include financial figures in the message.
- A job is marked sent if at least one configured recipient succeeds; partial failures are recorded as an aggregate count. Daily reports are email-only. Queue deduplication prevents duplicate enqueueing, but provider delivery is at-least-once: a worker crash after provider acceptance but before the database update can cause a retry and duplicate message. Review provider logs for partial deliveries.
- A missing provider configuration fails closed and retries with backoff. Jobs stop retrying after six attempts and remain visible as failed.
- This is an integration implementation, not a guarantee of provider delivery. Provider accounts, sender verification, consent, cron scheduling, monitoring and live tests are deployment prerequisites.
