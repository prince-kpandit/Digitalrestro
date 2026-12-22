import { requireMembership } from '@/lib/authz';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store, max-age=0' };

export async function GET() {
  try {
    const { supabase, membership } = await requireMembership();
    if (!['owner', 'manager'].includes(membership.role)) {
      return Response.json({ error: 'Forbidden' }, { status: 403, headers });
    }
    const { data, error } = await supabase.from('notification_delivery_attempts')
      .select('id,outbox_id,channel,recipient_kind,status,error_code,attempted_at')
      .eq('restaurant_id', membership.restaurant_id)
      .order('attempted_at', { ascending: false }).limit(100);
    if (error) return Response.json({ error: 'Delivery history unavailable. Apply migration 0028.' }, { status: 503, headers });
    return Response.json({ deliveries: data ?? [] }, { headers });
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    return Response.json({ error: message === 'UNAUTHENTICATED' ? 'Sign in required' : 'Select one active restaurant membership' }, {
      status: message === 'UNAUTHENTICATED' ? 401 : 400, headers,
    });
  }
}
