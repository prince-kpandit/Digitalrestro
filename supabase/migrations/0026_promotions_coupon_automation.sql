-- Phase 35: coupon discounts with transaction-safe redemption and manager controls.
alter table public.restaurant_offers
  add column if not exists discount_type text not null default 'percent' check (discount_type in ('percent','fixed')),
  add column if not exists discount_value bigint not null default 0 check (discount_value >= 0),
  add column if not exists min_order_minor bigint not null default 0 check (min_order_minor >= 0),
  add column if not exists max_discount_minor bigint check (max_discount_minor is null or max_discount_minor >= 0),
  add column if not exists usage_limit integer check (usage_limit is null or usage_limit > 0),
  add column if not exists usage_count integer not null default 0 check (usage_count >= 0);
alter table public.restaurant_offers add constraint restaurant_offers_discount_value_valid
  check (discount_value=0 or (discount_type='percent' and discount_value between 1 and 100) or (discount_type='fixed' and discount_value > 0));
alter table public.orders add column if not exists discount_minor bigint not null default 0 check (discount_minor >= 0);
alter table public.orders add column if not exists promo_offer_id uuid references public.restaurant_offers(id) on delete set null;
alter table public.restaurant_offers add constraint restaurant_offers_id_restaurant_unique unique(id,restaurant_id);
create table public.coupon_redemptions (
  id uuid primary key default gen_random_uuid(), restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  offer_id uuid not null, order_id uuid not null unique,
  discount_minor bigint not null check(discount_minor >= 0), redeemed_at timestamptz not null default now(),
  foreign key(order_id,restaurant_id) references public.orders(id,restaurant_id) on delete cascade,
  foreign key(offer_id,restaurant_id) references public.restaurant_offers(id,restaurant_id) on delete restrict
);
create index coupon_redemptions_offer_idx on public.coupon_redemptions(restaurant_id,offer_id,redeemed_at desc);
alter table public.coupon_redemptions enable row level security;
create policy coupon_redemptions_manager_read on public.coupon_redemptions for select to authenticated
 using(exists(select 1 from public.restaurant_memberships m where m.restaurant_id=coupon_redemptions.restaurant_id and m.user_id=auth.uid() and m.is_active and m.role in ('owner','manager')));
revoke insert,update,delete on public.coupon_redemptions from anon,authenticated;
create or replace function public.create_public_qr_order_with_payment_method(
  p_slug text,
  p_qr_token text,
  p_idempotency_key text,
  p_items jsonb,
  p_customer_note text default null,
  p_payment_method text default 'cash',
  p_coupon_code text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_restaurant public.restaurants%rowtype;
  v_table public.restaurant_tables%rowtype;
  v_session_id uuid;
  v_order_id uuid;
  v_subtotal bigint := 0;
  v_count integer;
  v_row record;
  v_existing public.orders%rowtype;
  v_variant public.menu_item_variants%rowtype;
  v_line_total bigint;
  v_addon_total bigint;
  v_addon_snapshot jsonb;
  v_option_snapshot jsonb;
  v_unit_price bigint;
  v_addon_id uuid;
  v_addon public.menu_item_addons%rowtype;
  v_item_name text;
  v_base_price bigint;
  v_item_id uuid;
  v_offer public.restaurant_offers%rowtype;
  v_discount bigint := 0;
  v_total bigint := 0;
begin
  if p_slug is null or length(p_slug) not between 1 and 80
     or p_qr_token is null or length(p_qr_token) <> 48
     or p_idempotency_key is null or length(p_idempotency_key) not between 16 and 100
     or p_idempotency_key !~ '^[A-Za-z0-9_-]+$'
     or p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 30 then
    raise exception 'Invalid order request' using errcode = '22023';
  end if;
  if p_payment_method is null or p_payment_method not in ('cash', 'counter') then
    raise exception 'Invalid payment method' using errcode = '22023';
  end if;
  if p_customer_note is not null and length(p_customer_note) > 500 then
    raise exception 'Customer note is too long' using errcode = '22023';
  end if;

  select r.* into v_restaurant
  from public.restaurants r join public.restaurant_tables t on t.restaurant_id = r.id
  where r.slug = lower(p_slug) and t.public_qr_token = p_qr_token;
  if not found then raise exception 'Invalid QR code' using errcode = 'P0002'; end if;
  select * into v_table from public.restaurant_tables
  where restaurant_id = v_restaurant.id and public_qr_token = p_qr_token for update;

  select * into v_existing from public.orders
  where restaurant_id = v_restaurant.id and idempotency_key = p_idempotency_key;
  if found then
    return jsonb_build_object('order_id',v_existing.id,'state',v_existing.state,
      'total_minor',v_existing.total_minor,'currency',v_existing.currency,
      'payment_method',v_existing.payment_method,'payment_state',v_existing.payment_state,'discount_minor',coalesce(v_existing.discount_minor,0),'duplicate',true);
  end if;

  if exists (
    select 1 from jsonb_array_elements(p_items) e
    where jsonb_typeof(e) <> 'object'
       or coalesce(e->>'menu_item_id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or coalesce(e->>'quantity','') !~ '^[0-9]{1,2}$'
       or (e->>'quantity')::integer not between 1 and 20
       or (e ? 'addon_ids' and jsonb_typeof(e->'addon_ids') <> 'array')
       or (e ? 'variant_id' and e->>'variant_id' is not null and e->>'variant_id' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
       or exists(select 1 from jsonb_array_elements_text(coalesce(e->'addon_ids','[]'::jsonb)) as ax(value) where ax.value !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
       or (select count(*) from jsonb_array_elements_text(coalesce(e->'addon_ids','[]'::jsonb))) <> (select count(distinct ax.value) from jsonb_array_elements_text(coalesce(e->'addon_ids','[]'::jsonb)) as ax(value))
       or (e ? 'notes' and (jsonb_typeof(e->'notes') <> 'string' or length(e->>'notes') > 250))
  ) then raise exception 'Invalid order items' using errcode = '22023'; end if;
  if (select count(*) from jsonb_array_elements(p_items)) <>
     (select count(distinct e->>'menu_item_id') from jsonb_array_elements(p_items) e) then
    raise exception 'Duplicate menu item' using errcode = '22023';
  end if;

  select count(*) into v_count
  from jsonb_array_elements(p_items) e
  join public.menu_items i on i.id=(e->>'menu_item_id')::uuid
    and i.restaurant_id=v_restaurant.id and i.is_available and i.inventory_available;
  if v_count <> jsonb_array_length(p_items) then
    raise exception 'One or more menu items are unavailable' using errcode = '22023';
  end if;

  -- Validate every selected option belongs to the selected item and is currently available.
  for v_row in select e from jsonb_array_elements(p_items) e loop
    if exists(select 1 from public.menu_item_variants v where v.restaurant_id=v_restaurant.id and v.menu_item_id=(v_row.e->>'menu_item_id')::uuid and v.is_available)
       and (not (v_row.e ? 'variant_id') or v_row.e->>'variant_id' is null) then
      raise exception 'Please choose a variant' using errcode='22023';
    end if;
    if v_row.e ? 'variant_id' and v_row.e->>'variant_id' is not null and not exists (
      select 1 from public.menu_item_variants v
      where v.id=(v_row.e->>'variant_id')::uuid and v.menu_item_id=(v_row.e->>'menu_item_id')::uuid
        and v.restaurant_id=v_restaurant.id and v.is_available
    ) then raise exception 'Selected variant is unavailable' using errcode='22023'; end if;
    if exists (
      select 1 from jsonb_array_elements_text(coalesce(v_row.e->'addon_ids','[]'::jsonb)) as x(value)
      where not exists (select 1 from public.menu_item_addons a where a.id=x.value::uuid
        and a.menu_item_id=(v_row.e->>'menu_item_id')::uuid and a.restaurant_id=v_restaurant.id and a.is_available)
    ) then raise exception 'Selected add-on is unavailable' using errcode='22023'; end if;
    if (select count(*) from jsonb_array_elements_text(coalesce(v_row.e->'addon_ids','[]'::jsonb))) > 10 then
      raise exception 'Too many add-ons selected' using errcode='22023';
    end if;
  end loop;

  -- Recompute subtotal from database prices; never trust client-provided prices.
  for v_row in select e from jsonb_array_elements(p_items) e loop
    select i.price_minor into v_unit_price from public.menu_items i
    where i.id=(v_row.e->>'menu_item_id')::uuid and i.restaurant_id=v_restaurant.id;
    if v_row.e->>'variant_id' is not null then
      select v.* into v_variant from public.menu_item_variants v
      where v.id=(v_row.e->>'variant_id')::uuid and v.restaurant_id=v_restaurant.id and v.is_available;
      v_unit_price := v_unit_price + v_variant.price_delta_minor;
    end if;
    select coalesce(sum(a.price_minor),0) into v_addon_total
    from jsonb_array_elements_text(coalesce(v_row.e->'addon_ids','[]'::jsonb)) as x(value)
    join public.menu_item_addons a on a.id=x.value::uuid and a.restaurant_id=v_restaurant.id
      and a.menu_item_id=(v_row.e->>'menu_item_id')::uuid and a.is_available;
    if v_unit_price + v_addon_total < 0 then raise exception 'Customized item price out of range' using errcode='22023'; end if;
    v_subtotal := v_subtotal + (v_unit_price + v_addon_total) * (v_row.e->>'quantity')::integer;
  end loop;
  if v_subtotal < 0 or v_subtotal > 1000000000000 then raise exception 'Order total out of range' using errcode='22023'; end if;

  -- Coupon validation and usage reservation happen inside this order transaction.
  if p_coupon_code is not null and length(trim(p_coupon_code)) > 0 then
    select * into v_offer from public.restaurant_offers
    where restaurant_id=v_restaurant.id and offer_code=upper(trim(p_coupon_code)) and is_active
      and starts_at <= now() and (ends_at is null or ends_at > now())
    for update;
    if not found then raise exception 'Coupon is invalid or expired' using errcode='22023'; end if;
    if v_offer.discount_value <= 0 then raise exception 'Coupon is not configured for discounts' using errcode='22023'; end if;
    if v_subtotal < v_offer.min_order_minor then raise exception 'Coupon minimum order not met' using errcode='22023'; end if;
    if v_offer.usage_limit is not null and v_offer.usage_count >= v_offer.usage_limit then
      raise exception 'Coupon usage limit reached' using errcode='22023';
    end if;
    if v_offer.discount_type='percent' then
      v_discount := floor(v_subtotal::numeric * v_offer.discount_value / 100)::bigint;
    else
      v_discount := v_offer.discount_value;
    end if;
    if v_offer.max_discount_minor is not null then v_discount := least(v_discount,v_offer.max_discount_minor); end if;
    v_discount := least(greatest(v_discount,0),v_subtotal);
    if v_discount <= 0 then raise exception 'Coupon discount is zero' using errcode='22023'; end if;
    update public.restaurant_offers set usage_count=usage_count+1 where id=v_offer.id;
  end if;
  v_total := v_subtotal - v_discount;

  insert into public.table_sessions(restaurant_id,table_id,status,verification_method,verified_at,expires_at)
  values(v_restaurant.id,v_table.id,'active','table_qr_token',now(),now()+interval '4 hours') returning id into v_session_id;
  insert into public.orders(restaurant_id,table_id,session_id,state,payment_state,payment_method,
    idempotency_key,subtotal_minor,tax_minor,total_minor,currency,discount_minor,promo_offer_id)
  values(v_restaurant.id,v_table.id,v_session_id,'placed','unpaid',p_payment_method,
    p_idempotency_key,v_subtotal,0,v_total,'NPR',v_discount,case when v_offer.id is not null then v_offer.id else null end) returning id into v_order_id;
  if v_offer.id is not null then
    insert into public.coupon_redemptions(restaurant_id,offer_id,order_id,discount_minor)
    values(v_restaurant.id,v_offer.id,v_order_id,v_discount);
  end if;
  update public.orders set customer_note=nullif(trim(p_customer_note),'') where id=v_order_id;

  for v_row in select e from jsonb_array_elements(p_items) e loop
    select i.name,i.price_minor,i.id into v_item_name,v_base_price,v_item_id
    from public.menu_items i where i.id=(v_row.e->>'menu_item_id')::uuid and i.restaurant_id=v_restaurant.id;
    v_unit_price := v_base_price;
    v_option_snapshot := '[]'::jsonb;
    if v_row.e->>'variant_id' is not null then
      select * into v_variant from public.menu_item_variants v where v.id=(v_row.e->>'variant_id')::uuid
        and v.restaurant_id=v_restaurant.id and v.is_available;
      v_unit_price := v_unit_price + v_variant.price_delta_minor;
      v_option_snapshot := v_option_snapshot || jsonb_build_array(jsonb_build_object('kind','variant','id',v_variant.id,'name',v_variant.name,'price_minor',v_variant.price_delta_minor));
    end if;
    for v_addon_id in select x.value::uuid from jsonb_array_elements_text(coalesce(v_row.e->'addon_ids','[]'::jsonb)) as x(value) loop
      select * into v_addon from public.menu_item_addons a where a.id=v_addon_id
        and a.restaurant_id=v_restaurant.id and a.menu_item_id=v_item_id and a.is_available;
      v_unit_price := v_unit_price + v_addon.price_minor;
      v_option_snapshot := v_option_snapshot || jsonb_build_array(jsonb_build_object('kind','addon','id',v_addon.id,'name',v_addon.name,'price_minor',v_addon.price_minor));
    end loop;
    insert into public.order_items(restaurant_id,order_id,menu_item_id,item_name_snapshot,quantity,unit_price_minor,notes,option_snapshot)
    values(v_restaurant.id,v_order_id,v_item_id,v_item_name,(v_row.e->>'quantity')::integer,v_unit_price,
      nullif(trim(v_row.e->>'notes'),''),v_option_snapshot);
  end loop;

  insert into public.audit_logs(restaurant_id,actor_user_id,action,target_type,target_id,metadata)
  values(v_restaurant.id,null,'guest_order_created','order',v_order_id,
    jsonb_build_object('table_id',v_table.id,'item_count',v_count,'customized',true));
  return jsonb_build_object('order_id',v_order_id,'state','placed','total_minor',v_total,'subtotal_minor',v_subtotal,'discount_minor',v_discount,
    'currency','NPR','payment_method',p_payment_method,'payment_state','unpaid','duplicate',false);
end;
$$;

revoke all on function public.create_public_qr_order_with_payment_method(text,text,text,jsonb,text,text,text) from public;
grant execute on function public.create_public_qr_order_with_payment_method(text,text,text,jsonb,text,text,text) to anon,authenticated;
comment on column public.orders.discount_minor is 'Server-calculated coupon discount in minor currency units; never client supplied.';

create or replace function public.get_public_qr_offers(p_slug text, p_qr_token text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_restaurant_id uuid; v_result jsonb;
begin
  if p_slug is null or length(p_slug) not between 1 and 80 or p_qr_token is null or length(p_qr_token) <> 48 then
    raise exception 'Invalid offer request' using errcode='22023';
  end if;
  select r.id into v_restaurant_id from public.restaurants r join public.restaurant_tables t on t.restaurant_id=r.id
    where r.slug=lower(p_slug) and t.public_qr_token=p_qr_token;
  if v_restaurant_id is null then raise exception 'Not found' using errcode='P0002'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('title',title,'description',description,'code',offer_code,
    'ends_at',ends_at,'discount_type',discount_type,'discount_value',discount_value) order by created_at desc),'[]'::jsonb)
    into v_result from public.restaurant_offers where restaurant_id=v_restaurant_id and is_active
      and starts_at<=now() and (ends_at is null or ends_at>now());
  return v_result;
end; $$;
revoke all on function public.get_public_qr_offers(text,text) from public;
grant execute on function public.get_public_qr_offers(text,text) to anon,authenticated;
