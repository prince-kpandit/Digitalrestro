import { requireMembership } from '@/lib/authz';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store, max-age=0' };

export async function GET() {
  try {
    const { supabase, membership } = await requireMembership();
    if (!['owner', 'manager'].includes(membership.role)) {
      return Response.json({ error: 'Forbidden' }, { status: 403, headers });
    }
    const { data, error } = await supabase
      .from('low_stock_alerts')
      .select('id, inventory_item_id, status, quantity_at_alert, reorder_level_at_alert, opened_at, inventory_items(name, unit)')
      .eq('restaurant_id', membership.restaurant_id)
      .eq('status', 'open')
      .order('opened_at', { ascending: false })
      .limit(100);
    if (error) return Response.json({ error: 'Alerts unavailable. Apply migration 0008.' }, { status: 503, headers });
    return Response.json({ alerts: data ?? [] }, { headers });
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    const status = message === 'UNAUTHENTICATED' ? 401 : message === 'FORBIDDEN' ? 403 : 400;
    return Response.json({ error: status === 401 ? 'Sign in required' : status === 403 ? 'Forbidden' : 'Select one active restaurant membership' }, { status, headers });
  }
}
