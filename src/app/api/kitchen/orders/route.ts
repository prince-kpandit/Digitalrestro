import { NextResponse } from 'next/server';
import { requireMembership } from '@/lib/authz';

export async function GET() {
  try {
    const { supabase, membership } = await requireMembership();
    if (!['owner', 'manager', 'staff', 'kitchen'].includes(membership.role))
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    const { data: orders, error } = await supabase.from('orders')
      .select('id,state,payment_state,payment_method,created_at,customer_note,total_minor,currency,restaurant_tables:table_id(display_name,table_code),order_items(id,quantity,unit_price_minor,item_name_snapshot,notes,option_snapshot)')
      .eq('restaurant_id', membership.restaurant_id)
      .in('state', ['placed', 'accepted', 'preparing', 'ready'])
      .order('created_at', { ascending: true });
    if (error) return NextResponse.json({ error: 'Could not load kitchen orders' }, { status: 500 });
    return NextResponse.json({ orders: orders ?? [] });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Request failed';
    const status = message === 'UNAUTHENTICATED' ? 401 : message === 'FORBIDDEN' ? 403 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
