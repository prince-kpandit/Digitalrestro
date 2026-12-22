-- Customer experience: public offers and one verified review per completed order.
create table if not exists public.restaurant_offers (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  title text not null check (length(trim(title)) between 3 and 80),
  description text not null default '' check (length(description) <= 500),
  offer_code text,
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  check (ends_at is null or ends_at > starts_at),
  unique (restaurant_id, offer_code)
);
create index if not exists restaurant_offers_active_idx
  on public.restaurant_offers(restaurant_id, is_active, starts_at, ends_at);

create table if not exists public.order_reviews (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  order_id uuid not null,
  rating smallint not null check (rating between 1 and 5),
  comment text not null default '' check (length(comment) <= 500),
  created_at timestamptz not null default now(),
  unique (order_id),
  foreign key (order_id, restaurant_id) references public.orders(id, restaurant_id) on delete cascade
);
create index if not exists order_reviews_restaurant_created_idx
  on public.order_reviews(restaurant_id, created_at desc);

alter table public.restaurant_offers enable row level security;
alter table public.order_reviews enable row level security;

create policy "offer managers read" on public.restaurant_offers
  for select to authenticated using (
    exists (select 1 from public.restaurant_memberships m
      where m.restaurant_id = restaurant_offers.restaurant_id and m.user_id = auth.uid()
        and m.is_active and m.role in ('owner','manager'))
  );
create policy "offer managers write" on public.restaurant_offers
  for all to authenticated using (
    exists (select 1 from public.restaurant_memberships m
      where m.restaurant_id = restaurant_offers.restaurant_id and m.user_id = auth.uid()
        and m.is_active and m.role in ('owner','manager'))
  ) with check (
    exists (select 1 from public.restaurant_memberships m
      where m.restaurant_id = restaurant_offers.restaurant_id and m.user_id = auth.uid()
        and m.is_active and m.role in ('owner','manager'))
  );
create policy "review managers read" on public.order_reviews
  for select to authenticated using (
    exists (select 1 from public.restaurant_memberships m
      where m.restaurant_id = order_reviews.restaurant_id and m.user_id = auth.uid()
        and m.is_active and m.role in ('owner','manager'))
  );

create or replace function public.get_public_qr_offers(p_slug text, p_qr_token text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_restaurant_id uuid; v_result jsonb;
begin
  if p_slug is null or length(p_slug) not between 1 and 80
     or p_qr_token is null or length(p_qr_token) <> 48 then
    raise exception 'Invalid offer request' using errcode = '22023';
  end if;
  select r.id into v_restaurant_id from public.restaurants r
    join public.restaurant_tables t on t.restaurant_id = r.id
    where r.slug = lower(p_slug) and t.public_qr_token = p_qr_token;
  if v_restaurant_id is null then raise exception 'Not found' using errcode = 'P0002'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'title', title, 'description', description, 'code', offer_code, 'ends_at', ends_at
  ) order by created_at desc), '[]'::jsonb) into v_result
  from public.restaurant_offers
  where restaurant_id = v_restaurant_id and is_active = true
    and starts_at <= now() and (ends_at is null or ends_at > now());
  return v_result;
end;
$$;

create or replace function public.submit_public_order_review(
  p_slug text, p_qr_token text, p_order_id uuid, p_rating integer, p_comment text default ''
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_restaurant_id uuid; v_table_id uuid; v_order_state public.order_state; v_review_id uuid;
begin
  if p_slug is null or length(p_slug) not between 1 and 80
    or p_qr_token is null or length(p_qr_token) <> 48
    or p_order_id is null or p_rating not between 1 and 5
    or coalesce(length(p_comment),0) > 500 then
    raise exception 'Invalid review' using errcode = '22023';
  end if;
  select r.id, t.id into v_restaurant_id, v_table_id
    from public.restaurants r join public.restaurant_tables t on t.restaurant_id = r.id
    where r.slug = lower(p_slug) and t.public_qr_token = p_qr_token;
  if v_restaurant_id is null then raise exception 'Order not found' using errcode = 'P0002'; end if;
  select state into v_order_state from public.orders
    where id = p_order_id and restaurant_id = v_restaurant_id and table_id = v_table_id;
  if not found or v_order_state not in ('served','closed') then
    raise exception 'Review available after service' using errcode = '42501';
  end if;
  insert into public.order_reviews(restaurant_id, order_id, rating, comment)
    values(v_restaurant_id, p_order_id, p_rating, trim(coalesce(p_comment,'')))
    on conflict(order_id) do nothing returning id into v_review_id;
  if v_review_id is null then raise exception 'Review already submitted' using errcode = '23505'; end if;
  return jsonb_build_object('success', true, 'review_id', v_review_id);
end;
$$;

revoke all on function public.get_public_qr_offers(text,text) from public;
revoke all on function public.submit_public_order_review(text,text,uuid,integer,text) from public;
grant execute on function public.get_public_qr_offers(text,text) to anon, authenticated;
grant execute on function public.submit_public_order_review(text,text,uuid,integer,text) to anon, authenticated;
revoke insert, update, delete on public.order_reviews from anon, authenticated;
