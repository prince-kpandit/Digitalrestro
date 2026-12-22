-- Phase 37: customer-controlled transactional order email notifications and delivery audit.
-- Marketing consent is separate and is never implied by this preference.
alter table public.customer_profiles
  add column if not exists order_email_notifications boolean not null default false;

create table if not exists public.notification_delivery_attempts (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  outbox_id uuid not null references public.notification_outbox(id) on delete cascade,
  channel text not null check (channel in ('email','sms','whatsapp')),
  recipient_kind text not null check (recipient_kind in ('customer','restaurant')),
  status text not null check (status in ('sent','failed','skipped')),
  error_code text,
  attempted_at timestamptz not null default now()
);
create index if not exists notification_delivery_attempts_tenant_idx
  on public.notification_delivery_attempts(restaurant_id, attempted_at desc);
create index if not exists notification_delivery_attempts_outbox_idx
  on public.notification_delivery_attempts(outbox_id, attempted_at desc);

alter table public.notification_delivery_attempts enable row level security;
revoke all on public.notification_delivery_attempts from public, anon, authenticated;
grant select on public.notification_delivery_attempts to authenticated;
create policy "managers read tenant notification delivery attempts"
  on public.notification_delivery_attempts for select to authenticated
  using (exists (
    select 1 from public.restaurant_memberships m
    where m.restaurant_id = notification_delivery_attempts.restaurant_id
      and m.user_id = auth.uid() and m.is_active and m.role in ('owner','manager')
  ));

-- Include the linked customer id in the private outbox payload; never include email/phone.
create or replace function public.enqueue_order_status_notification()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if old.state is distinct from new.state then
    insert into public.notification_outbox(restaurant_id,event_type,dedupe_key,payload)
    values(new.restaurant_id,'order_status','order:'||new.id::text||':state:'||new.state::text,
      jsonb_build_object('order_id',new.id,'order_state',new.state::text,
        'table_id',new.table_id,'customer_id',new.customer_id))
    on conflict(restaurant_id,dedupe_key) do nothing;
  end if;
  return new;
end $$;
revoke all on function public.enqueue_order_status_notification() from public,anon,authenticated;

comment on column public.customer_profiles.order_email_notifications is
  'Explicit opt-in for transactional order-status emails; separate from marketing_opt_in.';
comment on table public.notification_delivery_attempts is
  'Tenant-scoped delivery audit; stores channel and outcome but never recipient address or message body.';
