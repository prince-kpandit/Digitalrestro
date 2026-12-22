-- SMART DINE AI v0.9 inventory and expense ledger.
create table if not exists public.inventory_items (
 id uuid primary key default gen_random_uuid(),
 restaurant_id uuid not null references public.restaurants(id) on delete cascade,
 name text not null,
 unit text not null check(unit in ('kg','g','l','ml','pcs','pack')),
 quantity_on_hand numeric(14,3) not null default 0 check(quantity_on_hand>=0),
 reorder_level numeric(14,3) not null default 0 check(reorder_level>=0),
 unit_cost_paisa bigint not null default 0 check(unit_cost_paisa>=0),
 is_active boolean not null default true,
 created_at timestamptz not null default now(),
 unique(restaurant_id,name)
);
create table if not exists public.inventory_movements (
 id uuid primary key default gen_random_uuid(),
 restaurant_id uuid not null references public.restaurants(id) on delete cascade,
 item_id uuid not null references public.inventory_items(id) on delete restrict,
 direction text not null check(direction in ('in','out')),
 quantity numeric(14,3) not null check(quantity>0),
 reason text not null,
 created_by uuid,
 created_at timestamptz not null default now()
);
create index if not exists inventory_movements_tenant_item on public.inventory_movements(restaurant_id,item_id,created_at desc);
create table if not exists public.restaurant_expenses (
 id uuid primary key default gen_random_uuid(),
 restaurant_id uuid not null references public.restaurants(id) on delete cascade,
 category text not null check(category in ('utilities','rent','salary','maintenance','transport','other')),
 description text,
 amount_paisa bigint not null check(amount_paisa>0),
 expense_date date not null default current_date,
 created_by uuid,
 created_at timestamptz not null default now()
);
create index if not exists restaurant_expenses_tenant_date on public.restaurant_expenses(restaurant_id,expense_date desc);
alter table public.inventory_items enable row level security;
alter table public.inventory_movements enable row level security;
alter table public.restaurant_expenses enable row level security;

drop policy if exists inventory_items_manager_read on public.inventory_items;
create policy inventory_items_manager_read on public.inventory_items for select to authenticated using (
 exists(select 1 from public.restaurant_members m where m.restaurant_id=inventory_items.restaurant_id and m.user_id=auth.uid() and m.role in ('owner','manager'))
);
drop policy if exists inventory_movements_manager_read on public.inventory_movements;
create policy inventory_movements_manager_read on public.inventory_movements for select to authenticated using (
 exists(select 1 from public.restaurant_members m where m.restaurant_id=inventory_movements.restaurant_id and m.user_id=auth.uid() and m.role in ('owner','manager'))
);
drop policy if exists restaurant_expenses_manager_read on public.restaurant_expenses;
create policy restaurant_expenses_manager_read on public.restaurant_expenses for select to authenticated using (
 exists(select 1 from public.restaurant_members m where m.restaurant_id=restaurant_expenses.restaurant_id and m.user_id=auth.uid() and m.role in ('owner','manager'))
);

create or replace function public.create_inventory_item(p_name text,p_unit text,p_opening_quantity numeric,p_reorder_level numeric,p_unit_cost_paisa bigint)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_user uuid:=auth.uid();v_restaurant uuid;v_role text;v_item public.inventory_items%rowtype;
begin
 if v_user is null then raise exception 'unauthorized';end if;
 select restaurant_id,role into v_restaurant,v_role from public.restaurant_members where user_id=v_user limit 1;
 if v_role not in ('owner','manager') then raise exception 'forbidden';end if;
 if length(trim(p_name))<2 or p_unit not in ('kg','g','l','ml','pcs','pack') or p_opening_quantity<0 or p_reorder_level<0 or p_unit_cost_paisa<0 then raise exception 'invalid item';end if;
 insert into public.inventory_items(restaurant_id,name,unit,quantity_on_hand,reorder_level,unit_cost_paisa)
 values(v_restaurant,trim(p_name),p_unit,p_opening_quantity,p_reorder_level,p_unit_cost_paisa) returning * into v_item;
 if p_opening_quantity>0 then
  insert into public.inventory_movements(restaurant_id,item_id,direction,quantity,reason,created_by)
  values(v_restaurant,v_item.id,'in',p_opening_quantity,'opening_stock',v_user);
 end if;
 return jsonb_build_object('id',v_item.id,'name',v_item.name,'unit',v_item.unit,'quantity_on_hand',v_item.quantity_on_hand,'reorder_level',v_item.reorder_level,'unit_cost_paisa',v_item.unit_cost_paisa,'is_active',v_item.is_active);
end $$;

create or replace function public.record_inventory_movement(p_item_id uuid,p_quantity numeric,p_direction text,p_reason text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_user uuid:=auth.uid();v_restaurant uuid;v_role text;v_item public.inventory_items%rowtype;
begin
 if v_user is null then raise exception 'unauthorized';end if;
 select restaurant_id,role into v_restaurant,v_role from public.restaurant_members where user_id=v_user limit 1;
 if v_role not in ('owner','manager') then raise exception 'forbidden';end if;
 if p_quantity<=0 or p_direction not in ('in','out') then raise exception 'invalid movement';end if;
 select * into v_item from public.inventory_items where id=p_item_id and restaurant_id=v_restaurant and is_active for update;
 if not found then raise exception 'item not found';end if;
 if p_direction='out' and v_item.quantity_on_hand<p_quantity then raise exception 'insufficient stock';end if;
 update public.inventory_items set quantity_on_hand=quantity_on_hand + case when p_direction='in' then p_quantity else -p_quantity end where id=p_item_id and restaurant_id=v_restaurant returning * into v_item;
 insert into public.inventory_movements(restaurant_id,item_id,direction,quantity,reason,created_by) values(v_restaurant,p_item_id,p_direction,p_quantity,left(p_reason,80),v_user);
 return jsonb_build_object('quantityOnHand',v_item.quantity_on_hand);
end $$;

create or replace function public.create_restaurant_expense(p_category text,p_amount_paisa bigint,p_description text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_user uuid:=auth.uid();v_restaurant uuid;v_role text;v_expense public.restaurant_expenses%rowtype;
begin
 if v_user is null then raise exception 'unauthorized';end if;
 select restaurant_id,role into v_restaurant,v_role from public.restaurant_members where user_id=v_user limit 1;
 if v_role not in ('owner','manager') then raise exception 'forbidden';end if;
 if p_category not in ('utilities','rent','salary','maintenance','transport','other') or p_amount_paisa<=0 then raise exception 'invalid expense';end if;
 insert into public.restaurant_expenses(restaurant_id,category,amount_paisa,description,created_by)
 values(v_restaurant,p_category,p_amount_paisa,left(p_description,500),v_user) returning * into v_expense;
 return jsonb_build_object('id',v_expense.id,'category',v_expense.category,'description',v_expense.description,'amount_paisa',v_expense.amount_paisa,'expense_date',v_expense.expense_date);
end $$;

revoke all on function public.create_inventory_item(text,text,numeric,numeric,bigint) from public;
revoke all on function public.record_inventory_movement(uuid,numeric,text,text) from public;
revoke all on function public.create_restaurant_expense(text,bigint,text) from public;
grant execute on function public.create_inventory_item(text,text,numeric,numeric,bigint) to authenticated;
grant execute on function public.record_inventory_movement(uuid,numeric,text,text) to authenticated;
grant execute on function public.create_restaurant_expense(text,bigint,text) to authenticated;
