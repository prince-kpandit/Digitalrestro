# Phase 38 — Customer Realtime Updates (Email-only release scope)

The authenticated customer order page subscribes to order status changes through Supabase Realtime. The originally planned Twilio phone verification, SMS and WhatsApp channels are **not enabled** in this release because they require a paid provider plan. Follow-up migration `0030_email_only_disable_phone_channels.sql` removes the phone verification and SMS/WhatsApp preference columns and disables legacy restaurant phone-channel settings.

Current communication channels are email only:
- Customer order email requires explicit transactional-email preference and a confirmed account email.
- Marketing email requires separate marketing opt-in.
- Reservation status emails use the email address provided with the reservation request.

Do not configure Twilio credentials. Reintroduce SMS, WhatsApp or phone OTP only after the owner explicitly requests them and has a suitable plan.

Migration `0029_customer_phone_verification_realtime.sql` still contains the initial phone-channel schema as historical migration state; migration `0030_email_only_disable_phone_channels.sql` is the active forward migration that removes it. Apply migrations in order on a fresh/staging database.
