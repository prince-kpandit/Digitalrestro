-- Phase 43: tenant-scoped staff directory metadata, shifts and attendance.
create table if not exists public.staff_shifts (
 id uuid primary key default gen_random_uuid(),
 restaurant_id uuid not null references public.restaurants(id) on delete cascade,
 membership_id uuid not null references public.restaurant_memberships(id) on delete cascade,
 starts_at timestamptz not null,
 ends_at timestamptz not null,
 role_label text not null default 'General',
 notes text,
 created_by uuid not null references auth.users(id),
 created_at timestamptz not null default now(),
 constraint staff_shift_time_valid check(ends_at > starts_at and ends_at-starts_at <= interval '18 hours'),
 constraint staff_shift_role_label_valid check(length(trim(role_label)) between 1 and 60),
 unique(id,restaurant_id)
);
create index if not exists staff_shifts_tenant_start_idx on public.staff_shifts(restaurant_id,starts_at);
create table if not exists public.staff_attendance (
 id uuid primary key default gen_random_uuid(),
 restaurant_id uuid not null references public.restaurants(id) on delete cascade,
 membership_id uuid not null references public.restaurant_memberships(id) on delete cascade,
 shift_id uuid,
 clock_in_at timestamptz not null default now(),
 clock_out_at timestamptz,
 note text,
 created_at timestamptz not null default now(),
 foreign key(shift_id,restaurant_id) references public.staff_shifts(id,restaurant_id),
 constraint staff_attendance_clock_order check(clock_out_at is null or clock_out_at > clock_in_at)
);
create unique index if not exists staff_attendance_one_open_shift_idx on public.staff_attendance(membership_id) where clock_out_at is null;
create index if not exists staff_attendance_tenant_time_idx on public.staff_attendance(restaurant_id,clock_in_at desc);
alter table public.staff_shifts enable row level security;
alter table public.staff_attendance enable row level security;
create policy staff_shifts_tenant_read on public.staff_shifts for select to authenticated using (
 exists(select 1 from public.restaurant_memberships m where m.id=staff_shifts.membership_id and m.restaurant_id=staff_shifts.restaurant_id and m.is_active)
 and exists(select 1 from public.restaurant_memberships me where me.restaurant_id=staff_shifts.restaurant_id and me.user_id=auth.uid() and me.is_active)
);
create policy staff_shifts_manager_write on public.staff_shifts for all to authenticated using (
 exists(select 1 from public.restaurant_memberships me where me.restaurant_id=staff_shifts.restaurant_id and me.user_id=auth.uid() and me.is_active and me.role in ('owner','manager'))
) with check (
 exists(select 1 from public.restaurant_memberships me where me.restaurant_id=staff_shifts.restaurant_id and me.user_id=auth.uid() and me.is_active and me.role in ('owner','manager'))
 and exists(select 1 from public.restaurant_memberships target where target.id=staff_shifts.membership_id and target.restaurant_id=staff_shifts.restaurant_id and target.is_active and target.role in ('staff','kitchen','manager'))
);
create policy staff_attendance_tenant_read on public.staff_attendance for select to authenticated using (
 exists(select 1 from public.restaurant_memberships me where me.restaurant_id=staff_attendance.restaurant_id and me.user_id=auth.uid() and me.is_active and (me.role in ('owner','manager') or me.id=staff_attendance.membership_id))
);
create policy staff_attendance_self_insert on public.staff_attendance for insert to authenticated with check (
 exists(select 1 from public.restaurant_memberships me where me.id=staff_attendance.membership_id and me.restaurant_id=staff_attendance.restaurant_id and me.user_id=auth.uid() and me.is_active and me.role in ('staff','kitchen','manager'))
 and (shift_id is null or exists(select 1 from public.staff_shifts s where s.id=shift_id and s.restaurant_id=staff_attendance.restaurant_id and s.membership_id=staff_attendance.membership_id))
);
create policy staff_attendance_self_update on public.staff_attendance for update to authenticated using (
 exists(select 1 from public.restaurant_memberships me where me.id=staff_attendance.membership_id and me.restaurant_id=staff_attendance.restaurant_id and me.user_id=auth.uid() and me.is_active)
) with check (
 exists(select 1 from public.restaurant_memberships me where me.id=staff_attendance.membership_id and me.restaurant_id=staff_attendance.restaurant_id and me.user_id=auth.uid() and me.is_active)
);
grant select on public.staff_shifts,public.staff_attendance to authenticated;
grant insert,update,delete on public.staff_shifts to authenticated;
grant insert on public.staff_attendance to authenticated;
grant update(clock_out_at) on public.staff_attendance to authenticated;
comment on table public.staff_shifts is 'Tenant-scoped scheduled shifts; only owner/manager may create or change shifts.';
comment on table public.staff_attendance is 'Staff self-service clock-in/out with one open attendance record per membership.';
