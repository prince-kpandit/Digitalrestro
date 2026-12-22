create table if not exists public.service_requests (
 id uuid primary key default gen_random_uuid(),
 restaurant_id uuid not null references public.restaurants(id) on delete cascade,
 table_id uuid not null,
 request_type text not null check(request_type in ('call_waiter','bill','water','cutlery','clean_table','other')),
 note text,
 status text not null default 'open' check(status in ('open','claimed','completed','cancelled')),
 created_by uuid, claimed_by uuid, completed_by uuid,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 foreign key(restaurant_id,table_id) references public.tables(restaurant_id,id) on delete cascade
);
create index if not exists service_requests_tenant_status_created on public.service_requests(restaurant_id,status,created_at);
alter table public.service_requests enable row level security;
drop policy if exists service_requests_staff_read on public.service_requests;
create policy service_requests_staff_read on public.service_requests for select to authenticated using (
 exists(select 1 from public.restaurant_members m where m.restaurant_id=service_requests.restaurant_id and m.user_id=auth.uid() and m.role in ('owner','manager','staff'))
);
revoke insert,update,delete on public.service_requests from authenticated;
create or replace function public.update_service_request(p_request_id uuid,p_target_status text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_user uuid:=auth.uid(); v_restaurant uuid; v_role text; v_current text;
begin
 if v_user is null then raise exception 'unauthorized'; end if;
 if p_target_status not in ('claimed','completed') then raise exception 'invalid status'; end if;
 select restaurant_id,role into v_restaurant,v_role from public.restaurant_members where user_id=v_user limit 1;
 if v_role is null or v_role not in ('owner','manager','staff') then raise exception 'forbidden'; end if;
 select status into v_current from public.service_requests where id=p_request_id and restaurant_id=v_restaurant for update;
 if v_current is null then raise exception 'request not found'; end if;
 if p_target_status='claimed' and v_current<>'open' then raise exception 'request is not open'; end if;
 if p_target_status='completed' and v_current not in ('open','claimed') then raise exception 'request cannot be completed'; end if;
 update public.service_requests set status=p_target_status,claimed_by=case when p_target_status='claimed' then v_user else claimed_by end,completed_by=case when p_target_status='completed' then v_user else completed_by end,updated_at=now() where id=p_request_id and restaurant_id=v_restaurant;
 insert into public.audit_logs(restaurant_id,user_id,action,entity_type,entity_id,metadata) values(v_restaurant,v_user,'service_request.status.transition','service_request',p_request_id,jsonb_build_object('from',v_current,'to',p_target_status));
 return jsonb_build_object('status','updated','request_id',p_request_id,'new_status',p_target_status);
end $$;
revoke all on function public.update_service_request(uuid,text) from public;
grant execute on function public.update_service_request(uuid,text) to authenticated;
do $$ begin
 if exists(select 1 from pg_publication where pubname='supabase_realtime') then
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='service_requests') then alter publication supabase_realtime add table public.service_requests; end if;
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='orders') then alter publication supabase_realtime add table public.orders; end if;
 end if;
end $$;
