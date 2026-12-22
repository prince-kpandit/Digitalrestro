# Phase 37 — Customer Email Notifications

Current release communication is email-only. Customer transactional order email requires explicit opt-in and a confirmed account email. Marketing email requires a separate marketing opt-in. Delivery attempts are audited without storing recipient addresses or message bodies.

- Resend is the only active notification provider adapter.
- SMS, WhatsApp and phone OTP are disabled; do not configure Twilio credentials.
- Email requires `RESEND_API_KEY` and `NOTIFICATION_FROM_EMAIL` in the server-side secret store.
- The cron worker requires a strong `CRON_SECRET` and should be invoked only by a trusted scheduler.
- Delivery remains unverified until a real staging Resend delivery test is completed.
