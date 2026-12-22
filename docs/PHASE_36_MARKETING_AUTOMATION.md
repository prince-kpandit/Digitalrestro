# Phase 36 — Marketing & Customer Retention Automation

## Implemented
- Campaign type metadata: standard, happy hour, birthday, first order, returning customer.
- Customer birthday field and explicit `marketing_opt_in` consent, defaulting to false.
- Customer account preference form; customers can opt in or withdraw consent.
- Owner/manager offer form can create campaign-typed promotions.
- Service-role-only scheduler queues deduplicated `marketing_campaign` jobs for opted-in eligible customers.
- Queue payload contains identifiers and offer code only; no email address or phone number is copied.

## Important boundaries
- This migration does not send email, SMS, WhatsApp, or push notifications. A separately configured provider worker and verified consent/compliance process are required for delivery.
- Birthday campaign matching uses Asia/Kathmandu calendar date in this initial implementation.
- First-order and returning-customer segmentation is based on linked order history; customers with no linked order are not targeted.
- No online payment provider or payment sandbox is introduced. Cash and Pay at Counter remain the only payment choices.

## Validation
Run `npm test` and `bash -n` over scripts. Database migration, scheduler, provider delivery, TypeScript, lint, and production build still require staging credentials/dependencies and are not claimed as live-tested.
