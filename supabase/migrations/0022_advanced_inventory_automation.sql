-- Phase 30: option-aware stock deduction, audited wastage, and low-stock automation.
-- All deductions run in the same transaction as the first order acceptance.

create table if not exists public.recipe_option_ingredients (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  menu_item_id uuid not null,
  option_kind text not null check (option_kind in ('variant','addon')),
  option_id uuid not null,
  inventory_item_id uuid not null,
  quantity_per_option numeric(14,3) not null check (quantity_per_option > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (menu_item_id, restaurant_id) references public.menu_items(id, restaurant_id) on delete cascade,
  foreign key (inventory_item_id, restaurant_id) references public.inventory_items(id, restaurant_id) on delete restrict,
  unique (restaurant_id, option_kind, option_id, inventory_item_id)
);
create index if not exists recipe_option_ingredients_lookup_idx
  on public.recipe_option_ingredients(restaurant_id, option_kind, option_id);

create table if not exists public.inventory_wastage (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  inventory_item_id uuid not null,
  quantity numeric(14,3) not null check (quantity > 0),
  reason text not null check (char_length(trim(reason)) between 3 and 300),
  recorded_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  foreign key (inventory_item_id, restaurant_id) references public.inventory_items(id, restaurant_id) on delete restrict
);
create index if not exists inventory_wastage_tenant_date_idx
  on public.inventory_wastage(restaurant_id, created_at desc);

alter table public.recipe_option_ingredients enable row level security;
alter table public.inventory_wastage enable row level security;
create policy "recipe option ingredients tenant read" on public.recipe_option_ingredients
  for select to authenticated using (public.is_restaurant_member(restaurant_id));
create policy "inventory wastage tenant read" on public.inventory_wastage
  for select to authenticated using (public.is_restaurant_member(restaurant_id));
revoke all on public.recipe_option_ingredients, public.inventory_wastage from anon, authenticated;
grant select on public.recipe_option_ingredients, public.inventory_wastage to authenticated;

create or replace function public.set_recipe_option_ingredient(
  p_restaurant_id uuid, p_menu_item_id uuid, p_option_kind text, p_option_id uuid,
  p_inventory_item_id uuid, p_quantity numeric
) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare v_user uuid := auth.uid(); v_valid_option boolean; v_item public.inventory_items%rowtype; v_id uuid;
begin
  if v_user is null then raise exception 'unauthorized' using errcode='28000'; end if;
  if not exists(select 1 from public.restaurant_memberships m where m.restaurant_id=p_restaurant_id and m.user_id=v_user and m.is_active and m.role in ('owner','manager')) then
    raise exception 'forbidden' using errcode='42501';
  end if;
  if p_option_kind not in ('variant','addon') or p_quantity is null or p_quantity <= 0 or p_quantity > 1000000 then
    raise exception 'invalid option recipe' using errcode='22023';
  end if;
  if p_option_kind='variant' then
    select exists(select 1 from public.menu_item_variants where id=p_option_id and restaurant_id=p_restaurant_id and menu_item_id=p_menu_item_id) into v_valid_option;
  else
    select exists(select 1 from public.menu_item_addons where id=p_option_id and restaurant_id=p_restaurant_id and menu_item_id=p_menu_item_id) into v_valid_option;
  end if;
  if not v_valid_option then raise exception 'menu option not found' using errcode='P0002'; end if;
  select * into v_item from public.inventory_items where id=p_inventory_item_id and restaurant_id=p_restaurant_id and is_active for update;
  if not found then raise exception 'inventory item not found or inactive' using errcode='P0002'; end if;
  insert into public.recipe_option_ingredients(restaurant_id,menu_item_id,option_kind,option_id,inventory_item_id,quantity_per_option,updated_at)
  values(p_restaurant_id,p_menu_item_id,p_option_kind,p_option_id,p_inventory_item_id,p_quantity,now())
  on conflict(restaurant_id,option_kind,option_id,inventory_item_id)
  do update set quantity_per_option=excluded.quantity_per_option, updated_at=now()
  returning id into v_id;
  insert into public.audit_logs(restaurant_id,actor_user_id,action,target_type,target_id,metadata)
  values(p_restaurant_id,v_user,'inventory.option_recipe.saved','menu_item',p_menu_item_id,
    jsonb_build_object('option_kind',p_option_kind,'option_id',p_option_id,'inventory_item_id',p_inventory_item_id,'quantity',p_quantity));
  return jsonb_build_object('id',v_id,'status','saved','unit',v_item.unit);
end $$;
revoke all on function public.set_recipe_option_ingredient(uuid,uuid,text,uuid,uuid,numeric) from public,anon;
grant execute on function public.set_recipe_option_ingredient(uuid,uuid,text,uuid,uuid,numeric) to authenticated;

-- Replace the original base-only trigger with a combined base + selected-option calculation.
create or replace function public.deduct_recipe_inventory_on_accept()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare r record; v_item public.inventory_items%rowtype; v_required numeric(14,3);
begin
  if old.state is distinct from new.state and new.state='accepted' then
    for r in
      with required as (
        select oi.menu_item_id, ri.inventory_item_id,
               sum(oi.quantity * ri.quantity_per_menu_item)::numeric(14,3) as qty
        from public.order_items oi
        join public.recipe_ingredients ri on ri.restaurant_id=oi.restaurant_id and ri.menu_item_id=oi.menu_item_id
        where oi.restaurant_id=new.restaurant_id and oi.order_id=new.id
        group by oi.menu_item_id,ri.inventory_item_id
        union all
        select oi.menu_item_id, roi.inventory_item_id,
               sum(oi.quantity * roi.quantity_per_option)::numeric(14,3) as qty
        from public.order_items oi
        cross join lateral jsonb_array_elements(coalesce(oi.option_snapshot,'[]'::jsonb)) opt
        join public.recipe_option_ingredients roi
          on roi.restaurant_id=oi.restaurant_id and roi.menu_item_id=oi.menu_item_id
         and roi.option_kind=opt->>'kind' and roi.option_id=(opt->>'id')::uuid
        where oi.restaurant_id=new.restaurant_id and oi.order_id=new.id
        group by oi.menu_item_id,roi.inventory_item_id
      )
      select menu_item_id,inventory_item_id,sum(qty)::numeric(14,3) as required_qty
      from required group by menu_item_id,inventory_item_id
      order by inventory_item_id,menu_item_id
    loop
      if exists(select 1 from public.order_inventory_deductions d where d.restaurant_id=new.restaurant_id
        and d.order_id=new.id and d.menu_item_id=r.menu_item_id and d.inventory_item_id=r.inventory_item_id) then
        continue;
      end if;
      select * into v_item from public.inventory_items
       where id=r.inventory_item_id and restaurant_id=new.restaurant_id and is_active=true for update;
      if not found then raise exception 'recipe inventory item missing or inactive'; end if;
      v_required := r.required_qty;
      if v_item.quantity_on_hand < v_required then
        raise exception 'insufficient inventory for ingredient % (need %, have %)',v_item.name,v_required,v_item.quantity_on_hand;
      end if;
      update public.inventory_items set quantity_on_hand=quantity_on_hand-v_required
       where id=v_item.id and restaurant_id=new.restaurant_id;
      insert into public.inventory_movements(restaurant_id,item_id,direction,quantity,reason,created_by)
       values(new.restaurant_id,v_item.id,'out',v_required,'recipe_order:'||new.id::text,null);
      insert into public.order_inventory_deductions(restaurant_id,order_id,menu_item_id,inventory_item_id,quantity_deducted)
       values(new.restaurant_id,new.id,r.menu_item_id,r.inventory_item_id,v_required)
       on conflict(restaurant_id,order_id,menu_item_id,inventory_item_id) do nothing;
    end loop;
  end if;
  return new;
end $$;
revoke all on function public.deduct_recipe_inventory_on_accept() from public,anon,authenticated;

create or replace function public.record_inventory_wastage(
  p_restaurant_id uuid,p_item_id uuid,p_quantity numeric,p_reason text
) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_user uuid:=auth.uid(); v_item public.inventory_items%rowtype; v_wastage_id uuid;
begin
  if v_user is null then raise exception 'unauthorized' using errcode='28000'; end if;
  if not exists(select 1 from public.restaurant_memberships m where m.restaurant_id=p_restaurant_id and m.user_id=v_user and m.is_active and m.role in ('owner','manager')) then
    raise exception 'forbidden' using errcode='42501';
  end if;
  if p_quantity is null or p_quantity<=0 or p_quantity>100000000 or p_reason is null or char_length(trim(p_reason)) not between 3 and 300 then
    raise exception 'invalid wastage entry' using errcode='22023';
  end if;
  select * into v_item from public.inventory_items where id=p_item_id and restaurant_id=p_restaurant_id and is_active for update;
  if not found then raise exception 'inventory item not found' using errcode='P0002'; end if;
  if v_item.quantity_on_hand<p_quantity then raise exception 'insufficient stock for wastage' using errcode='22023'; end if;
  update public.inventory_items set quantity_on_hand=quantity_on_hand-p_quantity where id=p_item_id and restaurant_id=p_restaurant_id returning * into v_item;
  insert into public.inventory_movements(restaurant_id,item_id,direction,quantity,reason,created_by)
  values(p_restaurant_id,p_item_id,'out',p_quantity,'wastage:'||left(trim(p_reason),65),v_user);
  insert into public.inventory_wastage(restaurant_id,inventory_item_id,quantity,reason,recorded_by)
  values(p_restaurant_id,p_item_id,p_quantity,trim(p_reason),v_user) returning id into v_wastage_id;
  insert into public.audit_logs(restaurant_id,actor_user_id,action,target_type,target_id,metadata)
  values(p_restaurant_id,v_user,'inventory.wastage.recorded','inventory_item',p_item_id,
    jsonb_build_object('wastage_id',v_wastage_id,'quantity',p_quantity,'reason',trim(p_reason)));
  return jsonb_build_object('id',v_wastage_id,'quantity_on_hand',v_item.quantity_on_hand,'status','recorded');
end $$;
revoke all on function public.record_inventory_wastage(uuid,uuid,numeric,text) from public,anon;
grant execute on function public.record_inventory_wastage(uuid,uuid,numeric,text) to authenticated;


-- Public menu omits configured variants/add-ons whose own recipe cannot make one selection.
-- A stock update therefore changes option visibility on the next QR-menu fetch.
create or replace function public.get_public_qr_menu(p_slug text,p_qr_token text)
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
 select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'description',c.description,'sort_order',c.sort_order,'items',coalesce((
   select jsonb_agg(jsonb_build_object('id',i.id,'name',i.name,'description',i.description,'image_url',i.image_url,'price_minor',i.price_minor,'currency',i.currency,
    'variants',coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'name',v.name,'price_delta_minor',v.price_delta_minor) order by v.sort_order,v.name)
      from public.menu_item_variants v where v.restaurant_id=i.restaurant_id and v.menu_item_id=i.id and v.is_available
       and not exists(select 1 from public.recipe_option_ingredients roi join public.inventory_items inv
         on inv.id=roi.inventory_item_id and inv.restaurant_id=roi.restaurant_id
         where roi.restaurant_id=v.restaurant_id and roi.option_kind='variant' and roi.option_id=v.id
           and (not inv.is_active or inv.quantity_on_hand<roi.quantity_per_option))),'[]'::jsonb),
    'addons',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'name',a.name,'price_minor',a.price_minor) order by a.sort_order,a.name)
      from public.menu_item_addons a where a.restaurant_id=i.restaurant_id and a.menu_item_id=i.id and a.is_available
       and not exists(select 1 from public.recipe_option_ingredients roi join public.inventory_items inv
         on inv.id=roi.inventory_item_id and inv.restaurant_id=roi.restaurant_id
         where roi.restaurant_id=a.restaurant_id and roi.option_kind='addon' and roi.option_id=a.id
           and (not inv.is_active or inv.quantity_on_hand<roi.quantity_per_option))),'[]'::jsonb)) order by i.sort_order,i.name)
   from public.menu_items i where i.restaurant_id=v_restaurant.id and i.category_id=c.id and i.is_available=true and i.inventory_available=true),'[]'::jsonb))
   order by c.sort_order,c.name),'[]'::jsonb) into v_categories
 from public.menu_categories c where c.restaurant_id=v_restaurant.id and c.is_active=true;
 return jsonb_build_object('restaurant',jsonb_build_object('name',v_restaurant.name,'slug',v_restaurant.slug,'logo_url',v_restaurant.logo_url,'primary_color',v_restaurant.primary_color,'currency','NPR'),
   'table',jsonb_build_object('id',v_table.id,'name',v_table.display_name,'code',v_table.table_code),'categories',v_categories);
end $$;
revoke all on function public.get_public_qr_menu(text,text) from public;
grant execute on function public.get_public_qr_menu(text,text) to anon,authenticated;
