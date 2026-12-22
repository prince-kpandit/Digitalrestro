-- Phase 47: privacy-preserving customer segments and consent-safe campaign drafts.
create table public.marketing_campaign_drafts (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  name text not null check (length(trim(name)) between 2 and 100),
  segment text not null check (segment in ('all_opted_in','new_customers','repeat_customers','lapsed_customers','birthday_month')),
  email_subject text not null check (length(trim(email_subject)) between 2 and 160),
  email_body text not null check (length(trim(email_body)) between 2 and 10000),
  status text not null default 'draft' check (status in ('draft','archived')),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(id, restaurant_id)
);
create index marketing_campaign_drafts_restaurant_idx on public.marketing_campaign_drafts(restaurant_id, created_at desc);
alter table public.marketing_campaign_drafts enable row level security;
create policy marketing_campaign_drafts_manager_access on public.marketing_campaign_drafts for all to authenticated
  using (exists(select 1 from public.restaurant_memberships m where m.restaurant_id=marketing_campaign_drafts.restaurant_id and m.user_id=auth.uid() and m.is_active and m.role in ('owner','manager')))
  with check (exists(select 1 from public.restaurant_memberships m where m.restaurant_id=marketing_campaign_drafts.restaurant_id and m.user_id=auth.uid() and m.is_active and m.role in ('owner','manager')));

create or replace function public.get_customer_segment_counts(p_restaurant_id uuid)
returns table(segment text, customer_count bigint)
language plpgsql stable security definer set search_path=public,pg_temp as $$
begin
  if not exists (select 1 from public.restaurant_memberships m where m.restaurant_id=p_restaurant_id and m.user_id=auth.uid() and m.is_active and m.role in ('owner','manager')) then
    raise exception 'manager access required' using errcode='42501';
  end if;
  return query
  with customer_orders as (
    select o.customer_id, count(*) as order_count, max(o.created_at) as last_order_at
    from public.orders o
    where o.restaurant_id=p_restaurant_id and o.customer_id is not null
      and coalesce(o.state,'') not in ('cancelled','rejected')
    group by o.customer_id
  ), eligible as (
    select cp.user_id, cp.birthday, cp.marketing_opt_in,
      coalesce(co.order_count,0) as order_count, co.last_order_at
    from public.customer_profiles cp join customer_orders co on co.customer_id=cp.user_id
  )
  select 'all_opted_in', count(*) from eligible where marketing_opt_in
  union all select 'new_customers', count(*) from eligible where marketing_opt_in and order_count=1 and last_order_at >= now()-interval '30 days'
  union all select 'repeat_customers', count(*) from eligible where marketing_opt_in and order_count>=2
  union all select 'lapsed_customers', count(*) from eligible where marketing_opt_in and order_count>0 and last_order_at < now()-interval '60 days'
  union all select 'birthday_month', count(*) from eligible where marketing_opt_in and birthday is not null and extract(month from birthday)=extract(month from now() at time zone 'Asia/Kathmandu');
end;
$$;
revoke all on function public.get_customer_segment_counts(uuid) from public,anon;
grant execute on function public.get_customer_segment_counts(uuid) to authenticated;
comment on function public.get_customer_segment_counts(uuid) is 'Returns aggregate counts only; excludes customer identifiers and counts only explicit marketing opt-ins.';
