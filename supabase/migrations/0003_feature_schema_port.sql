-- Smart Dine AI v1.0: kitchen, staff service requests, inventory and expense schema
-- aligned to 0001_initial.sql. All privileged RPCs require an explicit tenant ID.

alter table public.orders add column if not exists priority text not null default 'normal'
  check (priority in ('low','normal','high','urgent'));

create table if not exists public.order_transition_requests (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  order_id uuid not null,
  idempotency_key text not null,
  target_state public.order_state not null,
  created_at timestamptz not null default now(),
  unique (restaurant_id, idempotency_key),
  foreign key (order_id, restaurant_id) references public.orders(id, restaurant_id) on delete cascade
);
create index if not exists order_transition_order_idx
  on public.order_transition_requests(restaurant_id, order_id, created_at desc);

create table if not exists public.service_requests (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  table_id uuid not null,
  request_type text not null check(request_type in ('call_waiter','bill','water','cutlery','clean_table','other')),
  note text check(note is null or length(note) <= 500),
  status text not null default 'open' check(status in ('open','claimed','completed','cancelled')),
  created_by uuid,
  claimed_by uuid,
  completed_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (table_id, restaurant_id) references public.restaurant_tables(id, restaurant_id) on delete cascade
);
create index if not exists service_requests_tenant_status_created
  on public.service_requests(restaurant_id, status, created_at);

create table if not exists public.inventory_items (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  name text not null check(length(trim(name)) between 2 and 100),
  unit text not null check(unit in ('kg','g','l','ml','pcs','pack')),
  quantity_on_hand numeric(14,3) not null default 0 check(quantity_on_hand >= 0),
  reorder_level numeric(14,3) not null default 0 check(reorder_level >= 0),
  unit_cost_paisa bigint not null default 0 check(unit_cost_paisa >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique(restaurant_id, name),
  unique(id, restaurant_id)
);
create table if not exists public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  item_id uuid not null,
  direction text not null check(direction in ('in','out')),
  quantity numeric(14,3) not null check(quantity > 0),
  reason text not null check(length(reason) between 1 and 80),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  foreign key(item_id, restaurant_id) references public.inventory_items(id, restaurant_id) on delete restrict
);
create index if not exists inventory_movements_tenant_item
  on public.inventory_movements(restaurant_id, item_id, created_at desc);
create table if not exists public.restaurant_expenses (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  category text not null check(category in ('utilities','rent','salary','maintenance','transport','other')),
  description text check(description is null or length(description) <= 500),
  amount_paisa bigint not null check(amount_paisa > 0),
  expense_date date not null default current_date,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
create index if not exists restaurant_expenses_tenant_date
  on public.restaurant_expenses(restaurant_id, expense_date desc);

alter table public.order_transition_requests enable row level security;
alter table public.service_requests enable row level security;
alter table public.inventory_items enable row level security;
alter table public.inventory_movements enable row level security;
alter table public.restaurant_expenses enable row level security;

create policy "tenant transition requests read" on public.order_transition_requests
  for select to authenticated using(public.is_restaurant_member(restaurant_id));
create policy "tenant service requests read" on public.service_requests
  for select to authenticated using(public.is_restaurant_member(restaurant_id));
create policy "tenant inventory items read" on public.inventory_items
  for select to authenticated using(public.is_restaurant_member(restaurant_id));
create policy "tenant inventory movements read" on public.inventory_movements
  for select to authenticated using(public.is_restaurant_member(restaurant_id));
create policy "tenant expenses read" on public.restaurant_expenses
  for select to authenticated using(public.is_restaurant_member(restaurant_id));
revoke insert, update, delete on public.order_transition_requests, public.service_requests,
  public.inventory_items, public.inventory_movements, public.restaurant_expenses from anon, authenticated;

create or replace function public.transition_kitchen_order(
  p_restaurant_id uuid, p_order_id uuid, p_target_status text, p_idempotency_key text
) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_user uuid:=auth.uid(); v_role public.member_role; v_current public.order_state; v_target public.order_state;
begin
  if v_user is null then raise exception 'unauthorized'; end if;
  if p_idempotency_key is null or length(p_idempotency_key) < 8 or length(p_idempotency_key) > 128 then raise exception 'invalid idempotency key'; end if;
  if p_target_status not in ('accepted','preparing','ready','served','cancelled') then raise exception 'invalid target state'; end if;
  select role into v_role from public.restaurant_memberships
   where restaurant_id=p_restaurant_id and user_id=v_user and is_active;
  if v_role is null or v_role not in ('owner','manager','kitchen') then raise exception 'forbidden'; end if;
  v_target := p_target_status::public.order_state;
  select state into v_current from public.orders
   where id=p_order_id and restaurant_id=p_restaurant_id for update;
  if v_current is null then raise exception 'order not found'; end if;
  insert into public.order_transition_requests(restaurant_id,order_id,idempotency_key,target_state)
   values(p_restaurant_id,p_order_id,p_idempotency_key,v_target) on conflict(restaurant_id,idempotency_key) do nothing;
  if not found then return jsonb_build_object('status','duplicate','order_id',p_order_id); end if;
  if not ((v_current='placed' and v_target in ('accepted','cancelled'))
       or (v_current='accepted' and v_target in ('preparing','cancelled'))
       or (v_current='preparing' and v_target='ready')
       or (v_current='ready' and v_target='served')) then
    raise exception 'invalid transition % -> %',v_current,v_target;
  end if;
  update public.orders set state=v_target where id=p_order_id and restaurant_id=p_restaurant_id;
  insert into public.audit_logs(restaurant_id,actor_user_id,action,target_type,target_id,metadata)
   values(p_restaurant_id,v_user,'order.state.transition','order',p_order_id,
    jsonb_build_object('from',v_current,'to',v_target,'idempotency_key',p_idempotency_key));
  return jsonb_build_object('status','updated','from',v_current,'to',v_target,'order_id',p_order_id);
end $$;

create or replace function public.update_service_request(
  p_restaurant_id uuid, p_request_id uuid, p_target_status text
) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_user uuid:=auth.uid(); v_role public.member_role; v_current text;
begin
  if v_user is null then raise exception 'unauthorized'; end if;
  if p_target_status not in ('claimed','completed') then raise exception 'invalid status'; end if;
  select role into v_role from public.restaurant_memberships
   where restaurant_id=p_restaurant_id and user_id=v_user and is_active;
  if v_role is null or v_role not in ('owner','manager','staff','kitchen') then raise exception 'forbidden'; end if;
  select status into v_current from public.service_requests
   where id=p_request_id and restaurant_id=p_restaurant_id for update;
  if v_current is null then raise exception 'request not found'; end if;
  if p_target_status='claimed' and v_current<>'open' then raise exception 'request is not open'; end if;
  if p_target_status='completed' and v_current not in ('open','claimed') then raise exception 'request cannot be completed'; end if;
  update public.service_requests set status=p_target_status,
   claimed_by=case when p_target_status='claimed' then v_user else claimed_by end,
   completed_by=case when p_target_status='completed' then v_user else completed_by end,
   updated_at=now() where id=p_request_id and restaurant_id=p_restaurant_id;
  insert into public.audit_logs(restaurant_id,actor_user_id,action,target_type,target_id,metadata)
   values(p_restaurant_id,v_user,'service_request.status.transition','service_request',p_request_id,
   jsonb_build_object('from',v_current,'to',p_target_status));
  return jsonb_build_object('status','updated','request_id',p_request_id,'new_status',p_target_status);
end $$;

create or replace function public.create_inventory_item(
 p_restaurant_id uuid,p_name text,p_unit text,p_opening_quantity numeric,p_reorder_level numeric,p_unit_cost_paisa bigint
) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_user uuid:=auth.uid();v_role public.member_role;v_item public.inventory_items%rowtype;
begin
 if v_user is null then raise exception 'unauthorized';end if;
 select role into v_role from public.restaurant_memberships where restaurant_id=p_restaurant_id and user_id=v_user and is_active;
 if v_role is null or v_role not in ('owner','manager') then raise exception 'forbidden';end if;
 if p_name is null or length(trim(p_name)) not between 2 and 100 or p_unit not in ('kg','g','l','ml','pcs','pack') or p_opening_quantity<0 or p_opening_quantity>100000000 or p_reorder_level<0 or p_unit_cost_paisa<0 then raise exception 'invalid item';end if;
 insert into public.inventory_items(restaurant_id,name,unit,quantity_on_hand,reorder_level,unit_cost_paisa)
 values(p_restaurant_id,trim(p_name),p_unit,p_opening_quantity,p_reorder_level,p_unit_cost_paisa) returning * into v_item;
 if p_opening_quantity>0 then insert into public.inventory_movements(restaurant_id,item_id,direction,quantity,reason,created_by)
 values(p_restaurant_id,v_item.id,'in',p_opening_quantity,'opening_stock',v_user); end if;
 return jsonb_build_object('id',v_item.id,'name',v_item.name,'unit',v_item.unit,'quantity_on_hand',v_item.quantity_on_hand,'reorder_level',v_item.reorder_level,'unit_cost_paisa',v_item.unit_cost_paisa,'is_active',v_item.is_active);
end $$;

create or replace function public.record_inventory_movement(
 p_restaurant_id uuid,p_item_id uuid,p_quantity numeric,p_direction text,p_reason text
) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_user uuid:=auth.uid();v_role public.member_role;v_item public.inventory_items%rowtype;
begin
 if v_user is null then raise exception 'unauthorized';end if;
 select role into v_role from public.restaurant_memberships where restaurant_id=p_restaurant_id and user_id=v_user and is_active;
 if v_role is null or v_role not in ('owner','manager') then raise exception 'forbidden';end if;
 if p_quantity<=0 or p_quantity>100000000 or p_direction not in ('in','out') or p_reason is null or length(trim(p_reason))=0 then raise exception 'invalid movement';end if;
 select * into v_item from public.inventory_items where id=p_item_id and restaurant_id=p_restaurant_id and is_active for update;
 if not found then raise exception 'item not found';end if;
 if p_direction='out' and v_item.quantity_on_hand<p_quantity then raise exception 'insufficient stock';end if;
 update public.inventory_items set quantity_on_hand=quantity_on_hand+case when p_direction='in' then p_quantity else -p_quantity end
 where id=p_item_id and restaurant_id=p_restaurant_id returning * into v_item;
 insert into public.inventory_movements(restaurant_id,item_id,direction,quantity,reason,created_by)
 values(p_restaurant_id,p_item_id,p_direction,p_quantity,left(trim(p_reason),80),v_user);
 return jsonb_build_object('quantityOnHand',v_item.quantity_on_hand);
end $$;

create or replace function public.create_restaurant_expense(
 p_restaurant_id uuid,p_category text,p_amount_paisa bigint,p_description text
) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_user uuid:=auth.uid();v_role public.member_role;v_expense public.restaurant_expenses%rowtype;
begin
 if v_user is null then raise exception 'unauthorized';end if;
 select role into v_role from public.restaurant_memberships where restaurant_id=p_restaurant_id and user_id=v_user and is_active;
 if v_role is null or v_role not in ('owner','manager') then raise exception 'forbidden';end if;
 if p_category not in ('utilities','rent','salary','maintenance','transport','other') or p_amount_paisa<=0 or p_amount_paisa>100000000000 then raise exception 'invalid expense';end if;
 insert into public.restaurant_expenses(restaurant_id,category,amount_paisa,description,created_by)
 values(p_restaurant_id,p_category,p_amount_paisa,left(p_description,500),v_user) returning * into v_expense;
 return jsonb_build_object('id',v_expense.id,'category',v_expense.category,'description',v_expense.description,'amount_paisa',v_expense.amount_paisa,'expense_date',v_expense.expense_date);
end $$;

revoke all on function public.transition_kitchen_order(uuid,uuid,text,text) from public,anon;
revoke all on function public.update_service_request(uuid,uuid,text) from public,anon;
revoke all on function public.create_inventory_item(uuid,text,text,numeric,numeric,bigint) from public,anon;
revoke all on function public.record_inventory_movement(uuid,uuid,numeric,text,text) from public,anon;
revoke all on function public.create_restaurant_expense(uuid,text,bigint,text) from public,anon;
grant execute on function public.transition_kitchen_order(uuid,uuid,text,text) to authenticated;
grant execute on function public.update_service_request(uuid,uuid,text) to authenticated;
grant execute on function public.create_inventory_item(uuid,text,text,numeric,numeric,bigint) to authenticated;
grant execute on function public.record_inventory_movement(uuid,uuid,numeric,text,text) to authenticated;
grant execute on function public.create_restaurant_expense(uuid,text,bigint,text) to authenticated;

do $$ begin
 if exists(select 1 from pg_publication where pubname='supabase_realtime') then
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='service_requests') then alter publication supabase_realtime add table public.service_requests; end if;
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='orders') then alter publication supabase_realtime add table public.orders; end if;
 end if;
end $$;
