-- Phase 38 scope adjustment: email-only until paid SMS/WhatsApp plans are explicitly requested.
drop trigger if exists customer_phone_verification_guard on public.customer_profiles;
drop function if exists public.invalidate_customer_phone_verification();
alter table public.customer_profiles
  drop column if exists phone_verified_at,
  drop column if exists phone_verified_phone,
  drop column if exists order_sms_notifications,
  drop column if exists order_whatsapp_notifications;

-- Delivery history is email-only in the current release.
alter table public.notification_delivery_attempts
  drop constraint if exists notification_delivery_attempts_channel_check;
alter table public.notification_delivery_attempts
  add constraint notification_delivery_attempts_channel_check check (channel = 'email');
comment on table public.notification_delivery_attempts is
  'Email-only delivery audit for current release; stores no recipient address or message body.';

-- Disable legacy restaurant SMS/WhatsApp settings without deleting their schema.
update public.restaurant_notification_settings set sms_recipients='{}', whatsapp_recipients='{}', sms_enabled=false, whatsapp_enabled=false;
