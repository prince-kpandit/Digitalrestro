-- Phase 28: menu media, configurable options, and recipe-driven availability.
alter table public.menu_items add column if not exists inventory_available boolean not null default true;
create index if not exists menu_items_tenant_stock_available_idx on public.menu_items(restaurant_id,inventory_available,is_available);

create table if not exists public.menu_item_variants (
 id uuid primary key default gen_random_uuid(), restaurant_id uuid not null references public.restaurants(id) on delete cascade,
 menu_item_id uuid not null, name text not null check(char_length(trim(name)) between 1 and 60),
 price_delta_minor bigint not null default 0 check(price_delta_minor between -1000000000 and 10000000000),
 is_available boolean not null default true, sort_order integer not null default 0 check(sort_order>=0),
 created_at timestamptz not null default now(),
 foreign key(menu_item_id,restaurant_id) references public.menu_items(id,restaurant_id) on delete cascade
);
create table if not exists public.menu_item_addons (
 id uuid primary key default gen_random_uuid(), restaurant_id uuid not null references public.restaurants(id) on delete cascade,
 menu_item_id uuid not null, name text not null check(char_length(trim(name)) between 1 and 60),
 price_minor bigint not null default 0 check(price_minor between 0 and 10000000000),
 is_available boolean not null default true, sort_order integer not null default 0 check(sort_order>=0),
 created_at timestamptz not null default now(),
 foreign key(menu_item_id,restaurant_id) references public.menu_items(id,restaurant_id) on delete cascade
);
create index if not exists menu_item_variants_menu_idx on public.menu_item_variants(restaurant_id,menu_item_id,is_available,sort_order);
create index if not exists menu_item_addons_menu_idx on public.menu_item_addons(restaurant_id,menu_item_id,is_available,sort_order);
alter table public.menu_item_variants enable row level security;
alter table public.menu_item_addons enable row level security;
create policy "menu variants tenant read" on public.menu_item_variants for select to authenticated using(public.is_restaurant_member(restaurant_id));
create policy "menu addons tenant read" on public.menu_item_addons for select to authenticated using(public.is_restaurant_member(restaurant_id));
revoke all on public.menu_item_variants,public.menu_item_addons from anon,authenticated;
grant select on public.menu_item_variants,public.menu_item_addons to authenticated;

create or replace function public.save_menu_option(
 p_restaurant_id uuid,p_option_id uuid,p_menu_item_id uuid,p_kind text,p_name text,p_price_minor bigint,p_is_available boolean,p_sort_order integer
) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_user uuid:=auth.uid(); v_id uuid;
begin
 if v_user is null then raise exception 'unauthorized' using errcode='28000'; end if;
 if not exists(select 1 from public.restaurant_memberships m where m.restaurant_id=p_restaurant_id and m.user_id=v_user and m.is_active and m.role in ('owner','manager')) then raise exception 'forbidden' using errcode='42501'; end if;
 if p_kind is null or p_kind not in ('variant','addon') or not exists(select 1 from public.menu_items i where i.id=p_menu_item_id and i.restaurant_id=p_restaurant_id)
 or p_name is null or length(trim(p_name)) not between 1 and 60 or p_price_minor is null or p_price_minor < 0
 or p_price_minor > 10000000000 or p_is_available is null or p_sort_order not between 0 and 100000 then raise exception 'invalid menu option' using errcode='22023'; end if;
 if p_kind='variant' then
   if p_option_id is null then insert into public.menu_item_variants(restaurant_id,menu_item_id,name,price_delta_minor,is_available,sort_order) values(p_restaurant_id,p_menu_item_id,trim(p_name),p_price_minor,p_is_available,p_sort_order) returning id into v_id;
   else update public.menu_item_variants set name=trim(p_name),price_delta_minor=p_price_minor,is_available=p_is_available,sort_order=p_sort_order where id=p_option_id and restaurant_id=p_restaurant_id and menu_item_id=p_menu_item_id returning id into v_id; end if;
 else
   if p_option_id is null then insert into public.menu_item_addons(restaurant_id,menu_item_id,name,price_minor,is_available,sort_order) values(p_restaurant_id,p_menu_item_id,trim(p_name),p_price_minor,p_is_available,p_sort_order) returning id into v_id;
   else update public.menu_item_addons set name=trim(p_name),price_minor=p_price_minor,is_available=p_is_available,sort_order=p_sort_order where id=p_option_id and restaurant_id=p_restaurant_id and menu_item_id=p_menu_item_id returning id into v_id; end if;
 end if;
 if v_id is null then raise exception 'menu option not found' using errcode='P0002'; end if;
 insert into public.audit_logs(restaurant_id,actor_user_id,action,target_type,target_id,metadata) values(p_restaurant_id,v_user,'menu.option.'||p_kind,'menu_item',p_menu_item_id,jsonb_build_object('option_id',v_id,'name',trim(p_name)));
 return jsonb_build_object('id',v_id,'kind',p_kind,'status','saved');
end $$;
revoke all on function public.save_menu_option(uuid,uuid,uuid,text,text,bigint,boolean,integer) from public,anon;
grant execute on function public.save_menu_option(uuid,uuid,uuid,text,text,bigint,boolean,integer) to authenticated;

-- A menu item is stock-available when every configured recipe ingredient can make at least one portion.
create or replace function public.refresh_menu_stock_for_inventory(p_restaurant_id uuid,p_inventory_item_id uuid)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
 update public.menu_items i set inventory_available = not exists(
   select 1 from public.recipe_ingredients ri join public.inventory_items inv on inv.id=ri.inventory_item_id and inv.restaurant_id=ri.restaurant_id
   where ri.restaurant_id=i.restaurant_id and ri.menu_item_id=i.id and (not inv.is_active or inv.quantity_on_hand < ri.quantity_per_menu_item)
 ) where i.restaurant_id=p_restaurant_id and exists(select 1 from public.recipe_ingredients ri where ri.restaurant_id=i.restaurant_id and ri.menu_item_id=i.id and ri.inventory_item_id=p_inventory_item_id);
end $$;
revoke all on function public.refresh_menu_stock_for_inventory(uuid,uuid) from public,anon,authenticated;
create or replace function public.menu_stock_sync_trigger() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin perform public.refresh_menu_stock_for_inventory(new.restaurant_id,new.id); return new; end $$;
revoke all on function public.menu_stock_sync_trigger() from public,anon,authenticated;
drop trigger if exists inventory_menu_stock_sync on public.inventory_items;
create trigger inventory_menu_stock_sync after insert or update of quantity_on_hand,is_active on public.inventory_items for each row execute function public.menu_stock_sync_trigger();

create or replace function public.menu_recipe_sync_trigger() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 update public.menu_items i set inventory_available = not exists(
  select 1 from public.recipe_ingredients ri join public.inventory_items inv on inv.id=ri.inventory_item_id and inv.restaurant_id=ri.restaurant_id
  where ri.restaurant_id=i.restaurant_id and ri.menu_item_id=i.id and (not inv.is_active or inv.quantity_on_hand < ri.quantity_per_menu_item)
 ) where i.restaurant_id=coalesce(new.restaurant_id,old.restaurant_id) and i.id=coalesce(new.menu_item_id,old.menu_item_id);
 return coalesce(new,old);
end $$;
revoke all on function public.menu_recipe_sync_trigger() from public,anon,authenticated;
drop trigger if exists recipe_menu_stock_sync on public.recipe_ingredients;
create trigger recipe_menu_stock_sync after insert or update or delete on public.recipe_ingredients for each row execute function public.menu_recipe_sync_trigger();

-- Supabase Storage public bucket for QR-menu delivery; writes are owner/manager tenant-folder scoped.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('menu-images','menu-images',true,5242880,array['image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=true,file_size_limit=5242880,allowed_mime_types=array['image/jpeg','image/png','image/webp'];
create policy "public read menu images" on storage.objects for select to public using(bucket_id='menu-images');
create policy "tenant managers upload menu images" on storage.objects for insert to authenticated with check(
 bucket_id='menu-images' and (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$' and exists(
  select 1 from public.restaurant_memberships m where m.restaurant_id=((storage.foldername(name))[1])::uuid and m.user_id=auth.uid() and m.is_active and m.role in ('owner','manager'))
);
create policy "tenant managers update menu images" on storage.objects for update to authenticated using(
 bucket_id='menu-images' and exists(select 1 from public.restaurant_memberships m where m.restaurant_id=((storage.foldername(name))[1])::uuid and m.user_id=auth.uid() and m.is_active and m.role in ('owner','manager'))
) with check(
 bucket_id='menu-images' and (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$' and exists(
  select 1 from public.restaurant_memberships m where m.restaurant_id=((storage.foldername(name))[1])::uuid and m.user_id=auth.uid() and m.is_active and m.role in ('owner','manager'))
);
create policy "tenant managers delete menu images" on storage.objects for delete to authenticated using(
 bucket_id='menu-images' and exists(select 1 from public.restaurant_memberships m where m.restaurant_id=((storage.foldername(name))[1])::uuid and m.user_id=auth.uid() and m.is_active and m.role in ('owner','manager'))
);

-- Public QR menu returns option metadata; actual option selection/price locking is reserved for the next ordering-contract phase.
create or replace function public.get_public_qr_menu(p_slug text,p_qr_token text)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_restaurant public.restaurants%rowtype; v_table public.restaurant_tables%rowtype; v_categories jsonb;
begin
 if p_slug is null or length(p_slug) not between 1 and 80 or p_qr_token is null or length(p_qr_token)<>48 then raise exception 'Invalid QR code' using errcode='22023'; end if;
 select r.* into v_restaurant from public.restaurants r join public.restaurant_tables t on t.restaurant_id=r.id where r.slug=lower(p_slug) and t.public_qr_token=p_qr_token;
 if not found then raise exception 'Invalid QR code' using errcode='P0002'; end if;
 select * into v_table from public.restaurant_tables where restaurant_id=v_restaurant.id and public_qr_token=p_qr_token;
 select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'description',c.description,'sort_order',c.sort_order,'items',coalesce((
  select jsonb_agg(jsonb_build_object('id',i.id,'name',i.name,'description',i.description,'image_url',i.image_url,'price_minor',i.price_minor,'currency',i.currency,
   'variants',coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'name',v.name,'price_delta_minor',v.price_delta_minor) order by v.sort_order,v.name) from public.menu_item_variants v where v.restaurant_id=i.restaurant_id and v.menu_item_id=i.id and v.is_available),'[]'::jsonb),
   'addons',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'name',a.name,'price_minor',a.price_minor) order by a.sort_order,a.name) from public.menu_item_addons a where a.restaurant_id=i.restaurant_id and a.menu_item_id=i.id and a.is_available),'[]'::jsonb)) order by i.sort_order,i.name)
  from public.menu_items i where i.restaurant_id=v_restaurant.id and i.category_id=c.id and i.is_available=true and i.inventory_available=true),'[]'::jsonb)) order by c.sort_order,c.name),'[]'::jsonb) into v_categories
 from public.menu_categories c where c.restaurant_id=v_restaurant.id and c.is_active=true;
 return jsonb_build_object('restaurant',jsonb_build_object('name',v_restaurant.name,'slug',v_restaurant.slug,'logo_url',v_restaurant.logo_url,'primary_color',v_restaurant.primary_color,'currency','NPR'),
 'table',jsonb_build_object('id',v_table.id,'name',v_table.display_name,'code',v_table.table_code),'categories',v_categories);
end $$;
revoke all on function public.get_public_qr_menu(text,text) from public;
grant execute on function public.get_public_qr_menu(text,text) to anon,authenticated;
comment on column public.menu_items.inventory_available is 'Computed from recipe ingredients; false when any ingredient cannot make one portion.';
