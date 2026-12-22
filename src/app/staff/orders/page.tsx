import { createClient } from '@/lib/supabase/server';
import KitchenBoard from '@/app/kitchen/ui';

export default async function StaffOrdersPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return <main className="p-6">Please sign in.</main>;
  const { data: memberships } = await supabase.from('restaurant_memberships')
    .select('restaurant_id,role').eq('user_id', user.id).eq('is_active', true);
  if (!memberships?.length) return <main className="p-6">Staff access denied.</main>;
  if (memberships.length !== 1) return <main className="p-6">Select a restaurant workspace first.</main>;
  const membership = memberships[0];
  if (!['owner', 'manager', 'staff', 'kitchen'].includes(membership.role))
    return <main className="p-6">Staff access denied.</main>;
  const { data: orders } = await supabase.from('orders')
    .select('id,state,payment_state,payment_method,total_minor,currency,created_at,customer_note,restaurant_tables:table_id(display_name,table_code),order_items(id,quantity,item_name_snapshot,notes)')
    .eq('restaurant_id', membership.restaurant_id)
    .in('state', ['placed', 'accepted', 'preparing', 'ready'])
    .order('created_at', { ascending: true });
  return <KitchenBoard initialOrders={orders ?? []} title="Staff Order Management" canConfirmPayments={membership.role !== 'kitchen'} />;
}
