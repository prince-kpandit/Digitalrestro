-- Phase 45: tenant-scoped suppliers, purchase orders and atomic stock receiving.
create table public.inventory_suppliers (
 id uuid primary key default gen_random_uuid(), restaurant_id uuid not null references public.restaurants(id) on delete cascade,
 name text not null check(length(trim(name)) between 2 and 120), contact_name text, email text, phone text, address text,
 notes text, is_active boolean not null default true, created_at timestamptz not null default now(),
 unique(id,restaurant_id), unique(restaurant_id,name)
);
create table public.inventory_purchase_orders (
 id uuid primary key default gen_random_uuid(), restaurant_id uuid not null references public.restaurants(id) on delete cascade,
 supplier_id uuid not null, order_number text not null, status text not null default 'draft' check(status in ('draft','ordered','partially_received','received','cancelled')),
 notes text, created_by uuid not null references auth.users(id), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(id,restaurant_id), unique(restaurant_id,order_number),
 foreign key(supplier_id,restaurant_id) references public.inventory_suppliers(id,restaurant_id)
);
create table public.inventory_purchase_order_lines (
 id uuid primary key default gen_random_uuid(), restaurant_id uuid not null, purchase_order_id uuid not null, item_id uuid not null,
 quantity_ordered numeric(14,3) not null check(quantity_ordered>0), quantity_received numeric(14,3) not null default 0 check(quantity_received>=0 and quantity_received<=quantity_ordered),
 unit_cost_paisa bigint not null check(unit_cost_paisa>=0), created_at timestamptz not null default now(),
 foreign key(purchase_order_id,restaurant_id) references public.inventory_purchase_orders(id,restaurant_id) on delete cascade,
 foreign key(item_id,restaurant_id) references public.inventory_items(id,restaurant_id),
 check(quantity_received<=quantity_ordered)
);
create index inventory_purchase_orders_tenant_date on public.inventory_purchase_orders(restaurant_id,created_at desc);
create index inventory_po_lines_order on public.inventory_purchase_order_lines(restaurant_id,purchase_order_id);
alter table public.inventory_suppliers enable row level security;
alter table public.inventory_purchase_orders enable row level security;
alter table public.inventory_purchase_order_lines enable row level security;
create policy inventory_suppliers_manager_read on public.inventory_suppliers for select to authenticated using(exists(select 1 from public.restaurant_memberships m where m.restaurant_id=inventory_suppliers.restaurant_id and m.user_id=auth.uid() and m.is_active and m.role in ('owner','manager')));
create policy inventory_po_manager_read on public.inventory_purchase_orders for select to authenticated using(exists(select 1 from public.restaurant_memberships m where m.restaurant_id=inventory_purchase_orders.restaurant_id and m.user_id=auth.uid() and m.is_active and m.role in ('owner','manager')));
create policy inventory_po_lines_manager_read on public.inventory_purchase_order_lines for select to authenticated using(exists(select 1 from public.restaurant_memberships m where m.restaurant_id=inventory_purchase_order_lines.restaurant_id and m.user_id=auth.uid() and m.is_active and m.role in ('owner','manager')));
revoke all on public.inventory_suppliers,public.inventory_purchase_orders,public.inventory_purchase_order_lines from anon,authenticated;
grant select on public.inventory_suppliers,public.inventory_purchase_orders,public.inventory_purchase_order_lines to authenticated;

create or replace function public.create_inventory_supplier(p_restaurant_id uuid,p_name text,p_contact_name text default null,p_email text default null,p_phone text default null,p_address text default null)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_user uuid:=auth.uid(); v_role public.member_role; v_row public.inventory_suppliers%rowtype;
begin
 if v_user is null then raise exception 'unauthorized'; end if;
 select role into v_role from public.restaurant_memberships where restaurant_id=p_restaurant_id and user_id=v_user and is_active;
 if v_role is null or v_role not in ('owner','manager') then raise exception 'forbidden'; end if;
 if p_name is null or length(trim(p_name)) not between 2 and 120 then raise exception 'invalid supplier'; end if;
 insert into public.inventory_suppliers(restaurant_id,name,contact_name,email,phone,address)
 values(p_restaurant_id,trim(p_name),nullif(trim(p_contact_name),''),nullif(trim(p_email),''),nullif(trim(p_phone),''),nullif(trim(p_address),'')) returning * into v_row;
 return to_jsonb(v_row);
end $$;

create or replace function public.create_inventory_purchase_order(p_restaurant_id uuid,p_supplier_id uuid,p_lines jsonb,p_notes text default null)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_user uuid:=auth.uid(); v_role public.member_role; v_po public.inventory_purchase_orders%rowtype; v_line jsonb; v_count integer:=0; v_number text;
begin
 if v_user is null then raise exception 'unauthorized'; end if;
 select role into v_role from public.restaurant_memberships where restaurant_id=p_restaurant_id and user_id=v_user and is_active;
 if v_role is null or v_role not in ('owner','manager') then raise exception 'forbidden'; end if;
 if not exists(select 1 from public.inventory_suppliers where id=p_supplier_id and restaurant_id=p_restaurant_id and is_active) then raise exception 'supplier not found'; end if;
 if p_lines is null or jsonb_typeof(p_lines)<>'array' or jsonb_array_length(p_lines) not between 1 and 100 then raise exception 'invalid purchase order lines'; end if;
 v_number:='PO-'||to_char(now() at time zone 'UTC','YYYYMMDD-HH24MISS')||'-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,6));
 insert into public.inventory_purchase_orders(restaurant_id,supplier_id,order_number,notes,created_by) values(p_restaurant_id,p_supplier_id,v_number,left(p_notes,1000),v_user) returning * into v_po;
 for v_line in select value from jsonb_array_elements(p_lines) loop
  if not (v_line ? 'itemId') or coalesce((v_line->>'quantity')::numeric,0)<=0 or coalesce((v_line->>'unitCostPaisa')::bigint,-1)<0 then raise exception 'invalid purchase order line'; end if;
  insert into public.inventory_purchase_order_lines(restaurant_id,purchase_order_id,item_id,quantity_ordered,unit_cost_paisa)
  select p_restaurant_id,v_po.id,i.id,(v_line->>'quantity')::numeric,(v_line->>'unitCostPaisa')::bigint
  from public.inventory_items i where i.id=(v_line->>'itemId')::uuid and i.restaurant_id=p_restaurant_id and i.is_active;
  if not found then raise exception 'inventory item not found'; end if;
  v_count:=v_count+1;
 end loop;
 update public.inventory_purchase_orders set status='ordered',updated_at=now() where id=v_po.id;
 insert into public.audit_logs(restaurant_id,actor_user_id,action,target_type,target_id,metadata) values(p_restaurant_id,v_user,'inventory.purchase_order.created','purchase_order',v_po.id,jsonb_build_object('order_number',v_number,'line_count',v_count));
 return jsonb_build_object('id',v_po.id,'order_number',v_number,'status','ordered','line_count',v_count);
end $$;

create or replace function public.receive_inventory_purchase_order(p_restaurant_id uuid,p_purchase_order_id uuid,p_receipts jsonb)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_user uuid:=auth.uid(); v_role public.member_role; v_po public.inventory_purchase_orders%rowtype; v_rec jsonb; v_line public.inventory_purchase_order_lines%rowtype; v_item public.inventory_items%rowtype; v_qty numeric; v_received integer:=0; v_pending boolean;
begin
 if v_user is null then raise exception 'unauthorized'; end if;
 select role into v_role from public.restaurant_memberships where restaurant_id=p_restaurant_id and user_id=v_user and is_active;
 if v_role is null or v_role not in ('owner','manager') then raise exception 'forbidden'; end if;
 if p_receipts is null or jsonb_typeof(p_receipts)<>'array' or jsonb_array_length(p_receipts) not between 1 and 100 then raise exception 'invalid receipts'; end if;
 select * into v_po from public.inventory_purchase_orders where id=p_purchase_order_id and restaurant_id=p_restaurant_id for update;
 if not found or v_po.status not in ('ordered','partially_received') then raise exception 'purchase order is not receivable'; end if;
 for v_rec in select value from jsonb_array_elements(p_receipts) loop
  v_qty:=coalesce((v_rec->>'quantity')::numeric,0);
  if v_qty<=0 then raise exception 'invalid received quantity'; end if;
  select * into v_line from public.inventory_purchase_order_lines where id=(v_rec->>'lineId')::uuid and purchase_order_id=v_po.id and restaurant_id=p_restaurant_id for update;
  if not found or v_line.quantity_received+v_qty>v_line.quantity_ordered then raise exception 'received quantity exceeds outstanding quantity'; end if;
  select * into v_item from public.inventory_items where id=v_line.item_id and restaurant_id=p_restaurant_id for update;
  update public.inventory_items set quantity_on_hand=quantity_on_hand+v_qty,unit_cost_paisa=v_line.unit_cost_paisa where id=v_item.id and restaurant_id=p_restaurant_id;
  update public.inventory_purchase_order_lines set quantity_received=quantity_received+v_qty where id=v_line.id;
  insert into public.inventory_movements(restaurant_id,item_id,direction,quantity,reason,created_by) values(p_restaurant_id,v_item.id,'in',v_qty,'purchase_order_receipt:'||v_po.order_number,v_user);
  v_received:=v_received+1;
 end loop;
 select exists(select 1 from public.inventory_purchase_order_lines where purchase_order_id=v_po.id and restaurant_id=p_restaurant_id and quantity_received<quantity_ordered) into v_pending;
 update public.inventory_purchase_orders set status=case when v_pending then 'partially_received' else 'received' end,updated_at=now() where id=v_po.id;
 insert into public.audit_logs(restaurant_id,actor_user_id,action,target_type,target_id,metadata) values(p_restaurant_id,v_user,'inventory.purchase_order.received','purchase_order',v_po.id,jsonb_build_object('receipt_lines',v_received,'status',case when v_pending then 'partially_received' else 'received' end));
 return jsonb_build_object('received_lines',v_received,'status',case when v_pending then 'partially_received' else 'received' end);
end $$;
revoke all on function public.create_inventory_supplier(uuid,text,text,text,text,text) from public,anon;
revoke all on function public.create_inventory_purchase_order(uuid,uuid,jsonb,text) from public,anon;
revoke all on function public.receive_inventory_purchase_order(uuid,uuid,jsonb) from public,anon;
grant execute on function public.create_inventory_supplier(uuid,text,text,text,text,text) to authenticated;
grant execute on function public.create_inventory_purchase_order(uuid,uuid,jsonb,text) to authenticated;
grant execute on function public.receive_inventory_purchase_order(uuid,uuid,jsonb) to authenticated;
