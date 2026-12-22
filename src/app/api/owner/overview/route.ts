import { requireMembership } from '@/lib/authz';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const { supabase, membership } = await requireMembership();
    if (membership.role !== 'owner') {
      return Response.json({ error: 'Forbidden' }, { status: 403, headers: { 'Cache-Control': 'no-store' } });
    }
    const { data, error } = await supabase.rpc('get_owner_dashboard_overview', {
      p_restaurant_id: membership.restaurant_id,
    });
    if (error) {
      const forbidden = /forbidden/i.test(error.message);
      return Response.json({ error: forbidden ? 'Forbidden' : 'Owner dashboard temporarily unavailable. Apply database migration 0017.' }, {
        status: forbidden ? 403 : 503, headers: { 'Cache-Control': 'no-store' },
      });
    }
    return Response.json(data, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Request failed';
    const status = message === 'UNAUTHENTICATED' ? 401 : message === 'FORBIDDEN' ? 403 : 400;
    return Response.json({ error: status === 401 ? 'Sign in required' : status === 403 ? 'Forbidden' : 'Select a single active restaurant membership' }, {
      status, headers: { 'Cache-Control': 'no-store' },
    });
  }
}
