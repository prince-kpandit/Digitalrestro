-- Phase 27: tenant-scoped menu management. All mutations go through role-checked RPCs.
alter table public.menu_categories
  add column if not exists description text not null default '';
alter table public.menu_items
  add column if not exists sort_order integer not null default 0;

alter table public.menu_categories
  add constraint menu_categories_name_length check (char_length(trim(name)) between 1 and 80),
  add constraint menu_categories_description_length check (char_length(description) <= 500);
alter table public.menu_items
  add constraint menu_items_name_length check (char_length(trim(name)) between 1 and 120),
  add constraint menu_items_description_length check (char_length(coalesce(description,'')) <= 1000),
  add constraint menu_items_price_reasonable check (price_minor between 0 and 10000000000),
  add constraint menu_items_sort_order_nonnegative check (sort_order >= 0);

create index if not exists menu_categories_tenant_active_order_idx
  on public.menu_categories(restaurant_id,is_active,sort_order,name);
create index if not exists menu_items_tenant_category_available_order_idx
  on public.menu_items(restaurant_id,category_id,is_available,sort_order,name);

create or replace function public.save_menu_category(
  p_restaurant_id uuid, p_category_id uuid, p_name text, p_description text, p_sort_order integer, p_is_active boolean
) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_user uuid:=auth.uid(); v_row public.menu_categories%rowtype;
begin
  if v_user is null then raise exception 'unauthorized' using errcode='28000'; end if;
  if not exists(select 1 from public.restaurant_memberships m where m.restaurant_id=p_restaurant_id and m.user_id=v_user and m.is_active and m.role in ('owner','manager')) then raise exception 'forbidden' using errcode='42501'; end if;
  if p_name is null or length(trim(p_name)) not between 1 and 80 or length(coalesce(p_description,''))>500 or p_sort_order not between 0 and 100000 or p_is_active is null then raise exception 'invalid category' using errcode='22023'; end if;
  if p_category_id is null then
    insert into public.menu_categories(restaurant_id,name,description,sort_order,is_active) values(p_restaurant_id,trim(p_name),coalesce(p_description,''),p_sort_order,p_is_active) returning * into v_row;
  else
    update public.menu_categories set name=trim(p_name),description=coalesce(p_description,''),sort_order=p_sort_order,is_active=p_is_active
      where id=p_category_id and restaurant_id=p_restaurant_id returning * into v_row;
    if not found then raise exception 'category not found' using errcode='P0002'; end if;
  end if;
  insert into public.audit_logs(restaurant_id,actor_user_id,action,target_type,target_id,metadata)
  values(p_restaurant_id,v_user,case when p_category_id is null then 'menu.category.created' else 'menu.category.updated' end,'menu_category',v_row.id,
    jsonb_build_object('name',v_row.name,'is_active',v_row.is_active));
  return to_jsonb(v_row);
end $$;

create or replace function public.save_menu_item(
  p_restaurant_id uuid,p_item_id uuid,p_category_id uuid,p_name text,p_description text,p_image_url text,
  p_price_minor bigint,p_currency text,p_is_available boolean,p_sort_order integer
) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_user uuid:=auth.uid(); v_row public.menu_items%rowtype;
begin
  if v_user is null then raise exception 'unauthorized' using errcode='28000'; end if;
  if not exists(select 1 from public.restaurant_memberships m where m.restaurant_id=p_restaurant_id and m.user_id=v_user and m.is_active and m.role in ('owner','manager')) then raise exception 'forbidden' using errcode='42501'; end if;
  if not exists(select 1 from public.menu_categories c where c.id=p_category_id and c.restaurant_id=p_restaurant_id) then raise exception 'invalid category' using errcode='22023'; end if;
  if p_name is null or length(trim(p_name)) not between 1 and 120 or length(coalesce(p_description,''))>1000
    or p_price_minor is null or p_price_minor not between 0 and 10000000000 or p_currency !~ '^[A-Z]{3}$'
    or p_is_available is null or p_sort_order not between 0 and 100000 then raise exception 'invalid menu item' using errcode='22023'; end if;
  if p_image_url is not null and (length(p_image_url)>2048 or p_image_url !~ '^https://') then raise exception 'image URL must use HTTPS' using errcode='22023'; end if;
  if p_item_id is null then
    insert into public.menu_items(restaurant_id,category_id,name,description,image_url,price_minor,currency,is_available,sort_order)
    values(p_restaurant_id,p_category_id,trim(p_name),coalesce(p_description,''),p_image_url,p_price_minor,p_currency,p_is_available,p_sort_order) returning * into v_row;
  else
    update public.menu_items set category_id=p_category_id,name=trim(p_name),description=coalesce(p_description,''),image_url=p_image_url,
      price_minor=p_price_minor,currency=p_currency,is_available=p_is_available,sort_order=p_sort_order
      where id=p_item_id and restaurant_id=p_restaurant_id returning * into v_row;
    if not found then raise exception 'menu item not found' using errcode='P0002'; end if;
  end if;
  insert into public.audit_logs(restaurant_id,actor_user_id,action,target_type,target_id,metadata)
  values(p_restaurant_id,v_user,case when p_item_id is null then 'menu.item.created' else 'menu.item.updated' end,'menu_item',v_row.id,
    jsonb_build_object('name',v_row.name,'category_id',v_row.category_id,'price_minor',v_row.price_minor,'is_available',v_row.is_available));
  return to_jsonb(v_row);
end $$;

create or replace function public.set_menu_item_availability(p_restaurant_id uuid,p_item_id uuid,p_is_available boolean)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_user uuid:=auth.uid(); v_row public.menu_items%rowtype;
begin
  if v_user is null then raise exception 'unauthorized' using errcode='28000'; end if;
  if not exists(select 1 from public.restaurant_memberships m where m.restaurant_id=p_restaurant_id and m.user_id=v_user and m.is_active and m.role in ('owner','manager')) then raise exception 'forbidden' using errcode='42501'; end if;
  if p_is_available is null then raise exception 'invalid availability' using errcode='22023'; end if;
  update public.menu_items set is_available=p_is_available where id=p_item_id and restaurant_id=p_restaurant_id returning * into v_row;
  if not found then raise exception 'menu item not found' using errcode='P0002'; end if;
  insert into public.audit_logs(restaurant_id,actor_user_id,action,target_type,target_id,metadata)
  values(p_restaurant_id,v_user,'menu.item.availability_changed','menu_item',v_row.id,jsonb_build_object('is_available',v_row.is_available));
  return to_jsonb(v_row);
end $$;

revoke all on function public.save_menu_category(uuid,uuid,text,text,integer,boolean) from public,anon;
revoke all on function public.save_menu_item(uuid,uuid,uuid,text,text,text,bigint,text,boolean,integer) from public,anon;
revoke all on function public.set_menu_item_availability(uuid,uuid,boolean) from public,anon;
grant execute on function public.save_menu_category(uuid,uuid,text,text,integer,boolean) to authenticated;
grant execute on function public.save_menu_item(uuid,uuid,uuid,text,text,text,bigint,text,boolean,integer) to authenticated;
grant execute on function public.set_menu_item_availability(uuid,uuid,boolean) to authenticated;

comment on table public.menu_categories is 'Tenant-owned menu categories; mutate through role-checked menu RPCs.';
comment on table public.menu_items is 'Tenant-owned menu items; mutate through role-checked menu RPCs. Image URLs are HTTPS references; uploads require a separately configured storage policy.';


-- Expose category descriptions and deterministic item ordering on public QR menus.
create or replace function public.get_public_qr_menu(p_slug text, p_qr_token text)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_restaurant public.restaurants%rowtype; v_table public.restaurant_tables%rowtype; v_categories jsonb;
begin
  if p_slug is null or length(p_slug) not between 1 and 80 or p_qr_token is null or length(p_qr_token)<>48 then
    raise exception 'Invalid QR code' using errcode='22023';
  end if;
  select r.* into v_restaurant from public.restaurants r join public.restaurant_tables t on t.restaurant_id=r.id
    where r.slug=lower(p_slug) and t.public_qr_token=p_qr_token;
  if not found then raise exception 'Invalid QR code' using errcode='P0002'; end if;
  select * into v_table from public.restaurant_tables where restaurant_id=v_restaurant.id and public_qr_token=p_qr_token;
  select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'description',c.description,'sort_order',c.sort_order,
    'items',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'name',i.name,'description',i.description,'image_url',i.image_url,
      'price_minor',i.price_minor,'currency',i.currency) order by i.sort_order,i.name)
      from public.menu_items i where i.restaurant_id=v_restaurant.id and i.category_id=c.id and i.is_available=true),'[]'::jsonb))
    order by c.sort_order,c.name),'[]'::jsonb) into v_categories
  from public.menu_categories c where c.restaurant_id=v_restaurant.id and c.is_active=true;
  return jsonb_build_object('restaurant',jsonb_build_object('name',v_restaurant.name,'slug',v_restaurant.slug,'logo_url',v_restaurant.logo_url,
    'primary_color',v_restaurant.primary_color,'currency','NPR'),'table',jsonb_build_object('id',v_table.id,'name',v_table.display_name,'code',v_table.table_code),'categories',v_categories);
end $$;
revoke all on function public.get_public_qr_menu(text,text) from public;
grant execute on function public.get_public_qr_menu(text,text) to anon,authenticated;
