-- Notification preferences and transactional outbox.
-- Providers are called by a server-only worker; database triggers never call external services.
create table if not exists public.restaurant_notification_settings (
  restaurant_id uuid primary key references public.restaurants(id) on delete cascade,
  email_recipients text[] not null default '{}',
  sms_recipients text[] not null default '{}',
  whatsapp_recipients text[] not null default '{}',
  email_enabled boolean not null default false,
  sms_enabled boolean not null default false,
  whatsapp_enabled boolean not null default false,
  daily_report_enabled boolean not null default false,
  updated_at timestamptz not null default now(),
  constraint notification_recipient_limits check (
    cardinality(email_recipients) <= 10 and cardinality(sms_recipients) <= 10 and cardinality(whatsapp_recipients) <= 10
  )
);

create table if not exists public.notification_outbox (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  event_type text not null check (event_type in ('order_status','low_stock','daily_report')),
  dedupe_key text not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending','processing','sent','failed')),
  attempts integer not null default 0 check (attempts >= 0),
  available_at timestamptz not null default now(),
  locked_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  unique (restaurant_id, dedupe_key)
);
create index if not exists notification_outbox_due_idx
  on public.notification_outbox(status, available_at, created_at)
  where status in ('pending','failed');
create index if not exists notification_outbox_tenant_idx
  on public.notification_outbox(restaurant_id, created_at desc);

alter table public.restaurant_notification_settings enable row level security;
alter table public.notification_outbox enable row level security;
create policy "managers manage notification settings" on public.restaurant_notification_settings
  for all to authenticated
  using (exists(select 1 from public.restaurant_memberships m where m.restaurant_id=restaurant_notification_settings.restaurant_id and m.user_id=auth.uid() and m.is_active and m.role in ('owner','manager')))
  with check (exists(select 1 from public.restaurant_memberships m where m.restaurant_id=restaurant_notification_settings.restaurant_id and m.user_id=auth.uid() and m.is_active and m.role in ('owner','manager')));
create policy "managers read notification history" on public.notification_outbox
  for select to authenticated
  using (exists(select 1 from public.restaurant_memberships m where m.restaurant_id=notification_outbox.restaurant_id and m.user_id=auth.uid() and m.is_active and m.role in ('owner','manager')));
revoke all on public.notification_outbox from anon, authenticated;
grant select on public.notification_outbox to authenticated;
revoke all on public.restaurant_notification_settings from anon, authenticated;
grant select, insert, update on public.restaurant_notification_settings to authenticated;

-- Queue an order-status event only when state changes. No customer PII is copied into payload.
create or replace function public.enqueue_order_status_notification()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if old.state is distinct from new.state then
    insert into public.notification_outbox(restaurant_id,event_type,dedupe_key,payload)
    values(new.restaurant_id,'order_status','order:'||new.id::text||':state:'||new.state::text,
      jsonb_build_object('order_id',new.id,'order_state',new.state::text,'table_id',new.table_id))
    on conflict(restaurant_id,dedupe_key) do nothing;
  end if;
  return new;
end $$;
revoke all on function public.enqueue_order_status_notification() from public,anon,authenticated;
drop trigger if exists order_status_notification_enqueue on public.orders;
create trigger order_status_notification_enqueue after update of state on public.orders
for each row execute function public.enqueue_order_status_notification();

-- Queue a low-stock alert once per alert opening. Alert resolution does not send a message.
create or replace function public.enqueue_low_stock_notification()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if new.status='open' and (tg_op='INSERT' or (tg_op='UPDATE' and old.status is distinct from new.status)) then
    insert into public.notification_outbox(restaurant_id,event_type,dedupe_key,payload)
    values(new.restaurant_id,'low_stock','low-stock:'||new.id::text,
      jsonb_build_object('alert_id',new.id,'inventory_item_id',new.inventory_item_id,
        'quantity',new.quantity_at_alert,'reorder_level',new.reorder_level_at_alert))
    on conflict(restaurant_id,dedupe_key) do nothing;
  end if;
  return new;
end $$;
revoke all on function public.enqueue_low_stock_notification() from public,anon,authenticated;
drop trigger if exists low_stock_notification_enqueue on public.low_stock_alerts;
create trigger low_stock_notification_enqueue after insert or update of status on public.low_stock_alerts
for each row execute function public.enqueue_low_stock_notification();

-- Service-role-only worker claim. SKIP LOCKED supports concurrent workers without double sends.
create or replace function public.claim_notification_jobs(p_limit integer default 20)
returns setof public.notification_outbox
language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if coalesce(auth.role(),'') <> 'service_role' then raise exception 'service role required'; end if;
  return query
  with picked as (
    select id from public.notification_outbox
    where ((status in ('pending','failed') and available_at <= now())
       or (status='processing' and locked_at < now()-interval '10 minutes'))
      and attempts < 6
    order by available_at, created_at
    for update skip locked
    limit greatest(1,least(coalesce(p_limit,20),100))
  )
  update public.notification_outbox n
    set status='processing', attempts=n.attempts+1, locked_at=now(), last_error=null
  from picked where n.id=picked.id
  returning n.*;
end $$;
revoke all on function public.claim_notification_jobs(integer) from public,anon,authenticated;
grant execute on function public.claim_notification_jobs(integer) to service_role;

-- Daily report jobs use a deterministic tenant/date key, so overlapping cron runs are safe.
create or replace function public.enqueue_daily_notification_reports()
returns integer language plpgsql security definer set search_path=public,pg_temp as $$
declare v_count integer;
begin
  if coalesce(auth.role(),'') <> 'service_role' then raise exception 'service role required'; end if;
  insert into public.notification_outbox(restaurant_id,event_type,dedupe_key,payload)
  select s.restaurant_id,'daily_report','daily-report:'||(now() at time zone r.timezone)::date::text,
    jsonb_build_object('report_date',(now() at time zone r.timezone)::date)
  from public.restaurant_notification_settings s
  join public.restaurants r on r.id=s.restaurant_id
  where s.daily_report_enabled and s.email_enabled
  on conflict(restaurant_id,dedupe_key) do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end $$;
revoke all on function public.enqueue_daily_notification_reports() from public,anon,authenticated;
grant execute on function public.enqueue_daily_notification_reports() to service_role;
