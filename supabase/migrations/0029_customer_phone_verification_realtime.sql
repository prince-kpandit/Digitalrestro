-- Phase 38: verified customer phone channels and realtime order status updates.
alter table public.customer_profiles
  add column if not exists phone_verified_at timestamptz,
  add column if not exists phone_verified_phone text,
  add column if not exists order_sms_notifications boolean not null default false,
  add column if not exists order_whatsapp_notifications boolean not null default false;

-- Authenticated users cannot forge verification, including on first profile insert.
-- A changed phone invalidates verification and both transactional phone consents.
create or replace function public.invalidate_customer_phone_verification()
returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
  if auth.uid() is not null then
    if tg_op = 'INSERT' then
      if new.phone_verified_at is not null or new.phone_verified_phone is not null then
        raise exception 'Phone verification fields are managed by the verification service';
      end if;
      new.order_sms_notifications := false;
      new.order_whatsapp_notifications := false;
    else
      if new.phone_verified_at is distinct from old.phone_verified_at or
         new.phone_verified_phone is distinct from old.phone_verified_phone then
        raise exception 'Phone verification fields are managed by the verification service';
      end if;
      if new.phone is distinct from old.phone then
        new.phone_verified_at := null;
        new.phone_verified_phone := null;
        new.order_sms_notifications := false;
        new.order_whatsapp_notifications := false;
      end if;
    end if;
  elsif tg_op = 'UPDATE' and new.phone is distinct from old.phone then
    new.phone_verified_at := null;
    new.phone_verified_phone := null;
    new.order_sms_notifications := false;
    new.order_whatsapp_notifications := false;
  end if;
  return new;
end $$;
drop trigger if exists customer_phone_verification_guard on public.customer_profiles;
create trigger customer_phone_verification_guard
before insert or update on public.customer_profiles
for each row execute function public.invalidate_customer_phone_verification();
revoke all on function public.invalidate_customer_phone_verification() from public,anon,authenticated;

comment on column public.customer_profiles.phone_verified_at is 'Set only by the server after successful phone verification.';
comment on column public.customer_profiles.phone_verified_phone is 'E.164 number that was verified; cleared whenever profile phone changes.';
comment on column public.customer_profiles.order_sms_notifications is 'Explicit opt-in for transactional order SMS; requires verified phone.';
comment on column public.customer_profiles.order_whatsapp_notifications is 'Explicit opt-in for transactional order WhatsApp; requires verified phone.';

-- Realtime is optional at the project level; add orders only when publication exists.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='orders') then
    alter publication supabase_realtime add table public.orders;
  end if;
end $$;
