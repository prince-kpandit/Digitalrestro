import { NextResponse } from 'next/server';
import { requireMembership } from '@/lib/authz';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export async function POST(req: Request) {
  try {
    const { supabase, membership } = await requireMembership();
    if (!['owner', 'manager', 'staff', 'kitchen'].includes(membership.role))
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    if (Number(req.headers.get('content-length') || 0) > 8_192)
      return NextResponse.json({ error: 'Request too large' }, { status: 413 });
    const body = await req.json().catch(() => null);
    if (!body || typeof body.requestId !== 'string' || !UUID.test(body.requestId)
        || !['claimed', 'completed'].includes(body.status))
      return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
    const { data, error } = await supabase.rpc('update_service_request', {
      p_restaurant_id: membership.restaurant_id,
      p_request_id: body.requestId,
      p_target_status: body.status,
    });
    if (error) return NextResponse.json({ error: 'Request update rejected' }, { status: 400 });
    return NextResponse.json({ result: data });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Request failed';
    return NextResponse.json({ error: message }, { status: message === 'UNAUTHENTICATED' ? 401 : 400 });
  }
}
