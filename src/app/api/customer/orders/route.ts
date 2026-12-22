import { createClient } from '@/lib/supabase/server';
export const dynamic = 'force-dynamic';
export async function GET() {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return Response.json({ error: 'Sign in required.' }, { status: 401 });
  const { data, error } = await supabase.from('orders').select('id,restaurant_id,state,payment_state,payment_method,total_minor,currency,created_at,order_items(item_name_snapshot,quantity,unit_price_minor,option_snapshot)').eq('customer_id', user.id).order('created_at', { ascending: false }).limit(50);
  if (error) return Response.json({ error: 'Order history unavailable.' }, { status: 503 });
  return Response.json({ orders: data }, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } });
}
