import { NextResponse } from 'next/server';
import { requireMembership } from '@/lib/authz';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const STATES = ['accepted', 'preparing', 'ready', 'served', 'cancelled'];

export async function POST(req: Request) {
  try {
    const { supabase, membership } = await requireMembership();
    if (!['owner', 'manager', 'staff', 'kitchen'].includes(membership.role))
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    if (Number(req.headers.get('content-length') || 0) > 8_192)
      return NextResponse.json({ error: 'Request too large' }, { status: 413 });
    const body = await req.json().catch(() => null);
    if (!body || typeof body.orderId !== 'string' || !UUID.test(body.orderId)
        || !STATES.includes(body.status) || typeof body.idempotencyKey !== 'string'
        || body.idempotencyKey.length < 8 || body.idempotencyKey.length > 128)
      return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
    const { data: result, error } = await supabase.rpc('transition_kitchen_order', {
      p_restaurant_id: membership.restaurant_id,
      p_order_id: body.orderId,
      p_target_status: body.status,
      p_idempotency_key: body.idempotencyKey,
    });
    if (error) return NextResponse.json({ error: 'Order transition rejected' }, { status: 400 });
    return NextResponse.json({ result });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Request failed';
    return NextResponse.json({ error: message }, { status: message === 'UNAUTHENTICATED' ? 401 : 400 });
  }
}
