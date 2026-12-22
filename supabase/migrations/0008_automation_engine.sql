-- Smart Dine AI automation engine.
-- Recipe quantities use the exact unit configured on the inventory item.
-- Stock is deducted atomically when an order first enters the accepted state.

create table if not exists public.recipe_ingredients (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  menu_item_id uuid not null,
  inventory_item_id uuid not null,
  quantity_per_menu_item numeric(14,3) not null check (quantity_per_menu_item > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (menu_item_id, restaurant_id) references public.menu_items(id, restaurant_id) on delete cascade,
  foreign key (inventory_item_id, restaurant_id) references public.inventory_items(id, restaurant_id) on delete restrict,
  unique (restaurant_id, menu_item_id, inventory_item_id)
);
create index if not exists recipe_ingredients_menu_idx
  on public.recipe_ingredients(restaurant_id, menu_item_id);

create table if not exists public.order_inventory_deductions (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  order_id uuid not null,
  menu_item_id uuid not null,
  inventory_item_id uuid not null,
  quantity_deducted numeric(14,3) not null check (quantity_deducted > 0),
  created_at timestamptz not null default now(),
  foreign key (order_id, restaurant_id) references public.orders(id, restaurant_id) on delete cascade,
  foreign key (menu_item_id, restaurant_id) references public.menu_items(id, restaurant_id),
  foreign key (inventory_item_id, restaurant_id) references public.inventory_items(id, restaurant_id),
  unique (restaurant_id, order_id, menu_item_id, inventory_item_id)
);

create table if not exists public.low_stock_alerts (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  inventory_item_id uuid not null,
  status text not null default 'open' check (status in ('open','resolved')),
  quantity_at_alert numeric(14,3) not null,
  reorder_level_at_alert numeric(14,3) not null,
  opened_at timestamptz not null default now(),
  resolved_at timestamptz,
  foreign key (inventory_item_id, restaurant_id) references public.inventory_items(id, restaurant_id) on delete cascade
);
create unique index if not exists low_stock_one_open_alert
  on public.low_stock_alerts(restaurant_id, inventory_item_id) where status = 'open';
create index if not exists low_stock_alerts_tenant_status
  on public.low_stock_alerts(restaurant_id, status, opened_at desc);

alter table public.recipe_ingredients enable row level security;
alter table public.order_inventory_deductions enable row level security;
alter table public.low_stock_alerts enable row level security;

create policy "recipe ingredients tenant read" on public.recipe_ingredients
  for select to authenticated using (public.is_restaurant_member(restaurant_id));
create policy "inventory deductions tenant read" on public.order_inventory_deductions
  for select to authenticated using (public.is_restaurant_member(restaurant_id));
create policy "low stock alerts tenant read" on public.low_stock_alerts
  for select to authenticated using (public.is_restaurant_member(restaurant_id));
revoke all on public.recipe_ingredients, public.order_inventory_deductions, public.low_stock_alerts from anon, authenticated;
grant select on public.recipe_ingredients, public.order_inventory_deductions, public.low_stock_alerts to authenticated;

-- Recipe writes are owner/manager only, and units must match the inventory item.
create or replace function public.set_recipe_ingredient(
  p_restaurant_id uuid, p_menu_item_id uuid, p_inventory_item_id uuid, p_quantity numeric
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_user uuid := auth.uid(); v_role public.member_role; v_menu_exists boolean; v_item public.inventory_items%rowtype;
begin
  if v_user is null then raise exception 'unauthorized'; end if;
  select role into v_role from public.restaurant_memberships
   where restaurant_id = p_restaurant_id and user_id = v_user and is_active = true;
  if v_role is null or v_role not in ('owner','manager') then raise exception 'forbidden'; end if;
  if p_quantity is null or p_quantity <= 0 or p_quantity > 1000000 then raise exception 'invalid recipe quantity'; end if;
  select exists(select 1 from public.menu_items where id=p_menu_item_id and restaurant_id=p_restaurant_id and is_available)
    into v_menu_exists;
  if not v_menu_exists then raise exception 'menu item not found or unavailable'; end if;
  select * into v_item from public.inventory_items
   where id=p_inventory_item_id and restaurant_id=p_restaurant_id and is_active = true;
  if not found then raise exception 'inventory item not found or inactive'; end if;
  insert into public.recipe_ingredients(restaurant_id,menu_item_id,inventory_item_id,quantity_per_menu_item,updated_at)
  values(p_restaurant_id,p_menu_item_id,p_inventory_item_id,p_quantity,now())
  on conflict(restaurant_id,menu_item_id,inventory_item_id)
  do update set quantity_per_menu_item=excluded.quantity_per_menu_item, updated_at=now();
  return jsonb_build_object('status','saved','unit',v_item.unit,'quantity_per_menu_item',p_quantity);
end $$;
revoke all on function public.set_recipe_ingredient(uuid,uuid,uuid,numeric) from public, anon;
grant execute on function public.set_recipe_ingredient(uuid,uuid,uuid,numeric) to authenticated;

-- Keep one open alert per ingredient while the stock is at/below its reorder level.
create or replace function public.refresh_low_stock_alert(p_restaurant_id uuid, p_item_id uuid)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare v_item public.inventory_items%rowtype;
begin
  select * into v_item from public.inventory_items
   where id=p_item_id and restaurant_id=p_restaurant_id and is_active = true for update;
  if not found then
    update public.low_stock_alerts set status='resolved', resolved_at=now()
     where restaurant_id=p_restaurant_id and inventory_item_id=p_item_id and status='open';
    return;
  end if;
  if v_item.quantity_on_hand <= v_item.reorder_level then
    insert into public.low_stock_alerts(restaurant_id,inventory_item_id,quantity_at_alert,reorder_level_at_alert)
    values(p_restaurant_id,p_item_id,v_item.quantity_on_hand,v_item.reorder_level)
    on conflict (restaurant_id,inventory_item_id) where status='open'
    do update set quantity_at_alert=excluded.quantity_at_alert,
                  reorder_level_at_alert=excluded.reorder_level_at_alert;
  else
    update public.low_stock_alerts set status='resolved', resolved_at=now()
     where restaurant_id=p_restaurant_id and inventory_item_id=p_item_id and status='open';
  end if;
end $$;
revoke all on function public.refresh_low_stock_alert(uuid,uuid) from public, anon, authenticated;

create or replace function public.inventory_alert_trigger()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
  perform public.refresh_low_stock_alert(new.restaurant_id,new.id);
  return new;
end $$;
revoke all on function public.inventory_alert_trigger() from public, anon, authenticated;
drop trigger if exists inventory_low_stock_alert_refresh on public.inventory_items;
create trigger inventory_low_stock_alert_refresh
after insert or update of quantity_on_hand, reorder_level, is_active on public.inventory_items
for each row execute function public.inventory_alert_trigger();

-- Atomic recipe deduction. The trigger runs in the same transaction as the
-- order transition: missing recipes are skipped, but insufficient stock aborts
-- acceptance so the kitchen cannot accept an order with unfulfillable stock.
create or replace function public.deduct_recipe_inventory_on_accept()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare r record; v_item public.inventory_items%rowtype; v_required numeric(14,3);
begin
  if old.state is distinct from new.state and new.state='accepted' then
    for r in
      select oi.menu_item_id, ri.inventory_item_id,
             sum(oi.quantity * ri.quantity_per_menu_item)::numeric(14,3) as required_qty
      from public.order_items oi
      join public.recipe_ingredients ri
        on ri.restaurant_id=oi.restaurant_id and ri.menu_item_id=oi.menu_item_id
      where oi.restaurant_id=new.restaurant_id and oi.order_id=new.id
      group by oi.menu_item_id, ri.inventory_item_id
      order by ri.inventory_item_id, oi.menu_item_id
    loop
      -- A unique ledger entry makes the deduction idempotent under retries.
      if exists(select 1 from public.order_inventory_deductions d
        where d.restaurant_id=new.restaurant_id and d.order_id=new.id
          and d.menu_item_id=r.menu_item_id and d.inventory_item_id=r.inventory_item_id) then
        continue;
      end if;
      select * into v_item from public.inventory_items
       where id=r.inventory_item_id and restaurant_id=new.restaurant_id and is_active=true for update;
      if not found then raise exception 'recipe inventory item missing or inactive'; end if;
      v_required := r.required_qty;
      if v_item.quantity_on_hand < v_required then
        raise exception 'insufficient inventory for ingredient % (need %, have %)', v_item.name, v_required, v_item.quantity_on_hand;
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
revoke all on function public.deduct_recipe_inventory_on_accept() from public, anon, authenticated;
drop trigger if exists order_accept_inventory_deduction on public.orders;
create trigger order_accept_inventory_deduction
after update of state on public.orders
for each row execute function public.deduct_recipe_inventory_on_accept();

-- Backfill initial low-stock alerts so the manager dashboard is immediately useful.
do $$
declare r record;
begin
  for r in select restaurant_id,id from public.inventory_items where is_active=true and quantity_on_hand<=reorder_level loop
    perform public.refresh_low_stock_alert(r.restaurant_id,r.id);
  end loop;
end $$;
