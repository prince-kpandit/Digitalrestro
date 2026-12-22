-- Phase 41: immutable billing documents for staff-confirmed cash/counter payments.
alter table public.restaurants add column if not exists pan_vat_number text;
create table public.billing_invoices (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  order_id uuid not null,
  invoice_number text not null,
  snapshot jsonb not null,
  issued_at timestamptz not null default now(),
  created_by uuid not null references auth.users(id),
  unique (restaurant_id, invoice_number),
  unique (restaurant_id, order_id),
  foreign key (order_id, restaurant_id) references public.orders(id, restaurant_id)
);
create index billing_invoices_tenant_issued_idx
  on public.billing_invoices(restaurant_id, issued_at desc);
alter table public.billing_invoices enable row level security;
create policy billing_invoices_staff_read on public.billing_invoices
  for select to authenticated using (exists (select 1 from public.restaurant_memberships m where m.restaurant_id=billing_invoices.restaurant_id and m.user_id=auth.uid() and m.is_active and m.role in ('owner','manager','staff')));
revoke all on public.billing_invoices from anon, authenticated;
grant select on public.billing_invoices to authenticated;

create or replace function public.issue_paid_order_invoice(p_restaurant_id uuid, p_order_id uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_actor uuid := auth.uid(); v_order public.orders%rowtype; v_restaurant public.restaurants%rowtype;
  v_existing public.billing_invoices%rowtype; v_number text; v_date text; v_seq bigint; v_snapshot jsonb; v_invoice public.billing_invoices%rowtype;
begin
  if v_actor is null then raise exception 'unauthenticated' using errcode='28000'; end if;
  if not exists (select 1 from public.restaurant_memberships m where m.restaurant_id=p_restaurant_id and m.user_id=v_actor and m.is_active and m.role in ('owner','manager','staff')) then
    raise exception 'forbidden' using errcode='42501'; end if;
  select * into v_order from public.orders where id=p_order_id and restaurant_id=p_restaurant_id for update;
  if not found then raise exception 'order not found' using errcode='P0002'; end if;
  if v_order.payment_state <> 'paid' then raise exception 'payment must be staff-confirmed before invoice issue' using errcode='22023'; end if;
  select * into v_existing from public.billing_invoices where restaurant_id=p_restaurant_id and order_id=p_order_id;
  if found then return jsonb_build_object('invoice_id',v_existing.id,'invoice_number',v_existing.invoice_number,'snapshot',v_existing.snapshot,'duplicate',true); end if;
  select * into v_restaurant from public.restaurants where id=p_restaurant_id;
  v_date := to_char(now() at time zone coalesce(v_restaurant.timezone,'Asia/Kathmandu'),'YYYYMMDD');
  perform pg_advisory_xact_lock(hashtextextended(p_restaurant_id::text || ':invoice:' || v_date,0));
  select count(*)+1 into v_seq from public.billing_invoices where restaurant_id=p_restaurant_id and invoice_number like 'SD-'||v_date||'-%';
  v_number := 'SD-'||v_date||'-'||lpad(v_seq::text,4,'0');
  v_snapshot := jsonb_build_object(
    'restaurant',jsonb_build_object('name',v_restaurant.name,'address',v_restaurant.address,'phone',v_restaurant.phone,'pan_vat_number',v_restaurant.pan_vat_number),
    'invoice_number',v_number,'order_id',v_order.id,'order_created_at',v_order.created_at,
    'issued_at',now(),'table', (select jsonb_build_object('code',t.table_code,'name',t.display_name) from public.restaurant_tables t where t.id=v_order.table_id and t.restaurant_id=p_restaurant_id),
    'items',(select coalesce(jsonb_agg(jsonb_build_object('name',i.item_name_snapshot,'quantity',i.quantity,'unit_price_minor',i.unit_price_minor,'line_total_minor',i.unit_price_minor*i.quantity) order by i.id),'[]'::jsonb) from public.order_items i where i.order_id=v_order.id and i.restaurant_id=p_restaurant_id),
    'subtotal_minor',v_order.subtotal_minor,'discount_minor',coalesce(v_order.discount_minor,0),'tax_minor',v_order.tax_minor,
    'total_minor',v_order.total_minor,'currency',v_order.currency,'payment_method',v_order.payment_method,'payment_state',v_order.payment_state
  );
  insert into public.billing_invoices(restaurant_id,order_id,invoice_number,snapshot,created_by)
    values(p_restaurant_id,p_order_id,v_number,v_snapshot,v_actor) returning * into v_invoice;
  insert into public.audit_logs(restaurant_id,actor_user_id,action,target_type,target_id,metadata)
    values(p_restaurant_id,v_actor,'billing_invoice_issued','order',p_order_id,jsonb_build_object('invoice_id',v_invoice.id,'invoice_number',v_number));
  return jsonb_build_object('invoice_id',v_invoice.id,'invoice_number',v_number,'snapshot',v_snapshot,'duplicate',false);
end; $$;
revoke all on function public.issue_paid_order_invoice(uuid,uuid) from public, anon;
grant execute on function public.issue_paid_order_invoice(uuid,uuid) to authenticated;
comment on table public.billing_invoices is 'Immutable invoice snapshots; created only after staff-confirmed cash/counter payment. Amounts are integer minor currency units.';

create or replace function public.update_owner_invoice_identity(p_restaurant_id uuid,p_pan_vat_number text)
returns boolean language plpgsql security definer set search_path=public,pg_temp as $$
declare v_actor uuid:=auth.uid();
begin
 if v_actor is null then raise exception 'unauthenticated' using errcode='28000'; end if;
 if not exists(select 1 from public.restaurant_memberships where restaurant_id=p_restaurant_id and user_id=v_actor and is_active and role='owner') then raise exception 'forbidden' using errcode='42501'; end if;
 if p_pan_vat_number is not null and length(trim(p_pan_vat_number)) not between 3 and 30 then raise exception 'invalid PAN/VAT number' using errcode='22023'; end if;
 update public.restaurants set pan_vat_number=nullif(trim(p_pan_vat_number),'') where id=p_restaurant_id;
 insert into public.audit_logs(restaurant_id,actor_user_id,action,target_type,metadata) values(p_restaurant_id,v_actor,'billing_identity_updated','restaurant',jsonb_build_object('pan_vat_number_set',p_pan_vat_number is not null and length(trim(p_pan_vat_number))>0));
 return true;
end; $$;
revoke all on function public.update_owner_invoice_identity(uuid,text) from public,anon;
grant execute on function public.update_owner_invoice_identity(uuid,text) to authenticated;
