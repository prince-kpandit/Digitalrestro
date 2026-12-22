-- QR ordering supports cash or payment at the physical counter only.
-- This records the customer's preference; it does not mark an order as paid.
alter table public.orders
  add column if not exists payment_method text not null default 'cash';

do $$ begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'orders_payment_method_check'
      and conrelid = 'public.orders'::regclass
  ) then
    alter table public.orders
      add constraint orders_payment_method_check
      check (payment_method in ('cash', 'counter'));
  end if;
end $$;

comment on column public.orders.payment_method is
  'Guest preference: cash, or pay at restaurant counter (including eSewa/other digital methods). Never proof of payment.';
