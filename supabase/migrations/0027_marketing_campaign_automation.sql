-- Phase 36: consent-based campaign segmentation and idempotent notification queueing.
alter table public.customer_profiles
  add column if not exists birthday date,
  add column if not exists marketing_opt_in boolean not null default false;

alter table public.restaurant_offers
  add column if not exists campaign_type text not null default 'standard'
    check (campaign_type in ('standard','happy_hour','birthday','first_order','returning'));

-- Extend the existing transactional outbox; delivery remains the responsibility of a configured worker/provider.
alter table public.notification_outbox drop constraint if exists notification_outbox_event_type_check;
alter table public.notification_outbox add constraint notification_outbox_event_type_check
  check (event_type in ('order_status','low_stock','daily_report','marketing_campaign'));

create index if not exists customer_profiles_marketing_optin_idx
  on public.customer_profiles(user_id) where marketing_opt_in = true;
create index if not exists restaurant_offers_campaign_due_idx
  on public.restaurant_offers(restaurant_id, starts_at, ends_at)
  where is_active and campaign_type <> 'standard';

-- A service-role scheduler queues one non-PII job per opted-in eligible customer.
-- It never sends email/SMS itself and does not bypass customer consent.
create or replace function public.enqueue_marketing_campaign_notifications(p_limit integer default 500)
returns integer
language plpgsql security definer set search_path=public,pg_temp as $$
declare v_count integer;
begin
  if coalesce(auth.role(),'') <> 'service_role' then raise exception 'service role required' using errcode='42501'; end if;
  with eligible as (
    select o.id as offer_id, o.restaurant_id, o.offer_code, o.title, cp.user_id,
      case o.campaign_type
        when 'birthday' then 'birthday'
        when 'first_order' then 'first_order'
        when 'returning' then 'returning'
        else 'scheduled'
      end as campaign_label
    from public.restaurant_offers o
    join public.customer_profiles cp on cp.marketing_opt_in = true
    where o.is_active and o.campaign_type <> 'standard'
      and o.starts_at <= now() and (o.ends_at is null or o.ends_at > now())
      and (
        (o.campaign_type='happy_hour')
        or (o.campaign_type='birthday' and cp.birthday is not null
          and extract(month from cp.birthday)=extract(month from now() at time zone 'Asia/Kathmandu')
          and extract(day from cp.birthday)=extract(day from now() at time zone 'Asia/Kathmandu'))
        or (o.campaign_type='first_order' and not exists(select 1 from public.orders x where x.restaurant_id=o.restaurant_id and x.customer_id=cp.user_id))
        or (o.campaign_type='returning'
          and exists(select 1 from public.orders x where x.restaurant_id=o.restaurant_id and x.customer_id=cp.user_id and x.created_at >= now()-interval '90 days')
          and not exists(select 1 from public.orders x where x.restaurant_id=o.restaurant_id and x.customer_id=cp.user_id and x.created_at >= now()-interval '30 days'))
      )
    order by o.starts_at, cp.user_id
    limit greatest(1,least(coalesce(p_limit,500),5000))
  ), inserted as (
    insert into public.notification_outbox(restaurant_id,event_type,dedupe_key,payload)
    select e.restaurant_id,'marketing_campaign',
      'campaign:'||e.offer_id::text||':customer:'||e.user_id::text,
      jsonb_build_object('offer_id',e.offer_id,'campaign_type',e.campaign_label,'offer_code',e.offer_code,'customer_id',e.user_id)
    from eligible e
    on conflict(restaurant_id,dedupe_key) do nothing
    returning id
  ) select count(*) into v_count from inserted;
  return v_count;
end; $$;
revoke all on function public.enqueue_marketing_campaign_notifications(integer) from public,anon,authenticated;
grant execute on function public.enqueue_marketing_campaign_notifications(integer) to service_role;

comment on column public.customer_profiles.marketing_opt_in is 'Explicit customer consent required before marketing campaign notifications are queued.';
comment on function public.enqueue_marketing_campaign_notifications(integer) is 'Service-role scheduler; queues consented recipients only. A separate configured provider worker performs delivery.';
