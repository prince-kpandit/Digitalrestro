# Phase 38 scope adjustment — email only

The paid phone channels are intentionally disabled for the current release. No Twilio credentials are required or read by the application. Customer phone OTP, SMS, and WhatsApp verification/delivery UI and API have been removed. Customer order updates and marketing notifications use email only, with the existing separate transactional-email and marketing-consent controls. Reintroduce phone channels only after the owner explicitly requests them and has an appropriate provider plan.

Migration `0030_email_only_disable_phone_channels.sql` removes Phase 38 phone-verification fields and phone-channel preferences while retaining the orders Realtime publication addition from migration 0029.

Required email configuration remains `RESEND_API_KEY` and `NOTIFICATION_FROM_EMAIL`; do not commit secrets.
