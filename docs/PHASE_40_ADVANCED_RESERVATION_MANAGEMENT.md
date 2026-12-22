# Phase 40 — Advanced Reservation Management

## Implemented
- Restaurant owner can configure a default reservation duration from 30 to 240 minutes (default 120).
- Public availability API returns 30-minute start slots that fit the restaurant's configured local opening hours, requested guest count, configured duration, and current pending/confirmed reservations.
- Public reservation form loads available slots dynamically for the selected date and guest count; it no longer accepts an arbitrary time from the customer UI.
- Reservation creation revalidates opening hours, future window, duration and table availability inside the database transaction. Browser availability is advisory only.
- Existing reservations retain their stored `ends_at` when the restaurant changes its default duration.
- Owner/manager can mark an elapsed confirmed reservation as `no_show`; the database rejects no-show for future reservations and treats it as a closed status.
- Reservation status notifications continue through the email-only outbox. No SMS, WhatsApp, phone OTP, Twilio or paid messaging integration is enabled.

## Migration
Apply migrations sequentially through `0032_advanced_reservation_management.sql`.

## Validation boundaries
Repository tests and static checks do not prove live PostgreSQL behavior. Apply the migration to a staging database and test timezone/DST boundaries, opening/closing edge cases, concurrent reservations, RLS and notification delivery before production release. The availability function intentionally uses 30-minute increments and the current weekly-hours schema supports same-day opening/closing intervals (not overnight hours).

## Not included in this phase
- Guest self-service reservation history/cancellation links.
- Automated reminder scheduling and calendar integrations.
- Automatic no-show classification; staff marks no-show manually after the reservation end.
