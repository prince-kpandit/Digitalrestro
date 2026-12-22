# Phase 47 — Customer Segments & Marketing Campaign Drafts

## Included
- Owner/manager marketing dashboard with aggregate counts for opted-in restaurant customers.
- Segments: all opted-in, new (first order in the last 30 days), repeat (2+ orders), lapsed (last order more than 60 days ago), and birthday month.
- Email campaign draft creation and listing.
- Tenant-scoped draft table with RLS and owner/manager-only access.
- Aggregate segment RPC checks active owner/manager membership and returns no customer identifiers.

## Safety and scope
- Only customers with `marketing_opt_in = true` are counted.
- Segment counts are restricted to customers with order history at the current restaurant.
- This phase saves drafts only. It does not send emails, schedule delivery, or expose recipient addresses.
- Email remains the only permitted communication channel. No SMS, WhatsApp, phone OTP, or Twilio integration is added.
- Cash and Pay at Counter payment options are unchanged.

## Migration
Apply `supabase/migrations/0039_marketing_segments_campaign_drafts.sql` to a disposable/staging database first, review the query plan and RLS behavior, then apply through the project's normal migration process. It has not been applied to any live database as part of this work.
