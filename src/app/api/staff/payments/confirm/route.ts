import { NextResponse } from 'next/server';
import { requireMembership } from '@/lib/authz';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const IDEMPOTENCY = /^[A-Za-z0-9_-]{16,100}$/;

export async function POST(req: Request) {
  try {
    const { supabase, membership } = await requireMembership();
    if (!['owner', 'manager', 'staff'].includes(membership.role))
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    if (Number(req.headers.get('content-length') || 0) > 4_096)
      return NextResponse.json({ error: 'Request too large' }, { status: 413 });
    const body = await req.json().catch(() => null);
    if (!body || typeof body.orderId !== 'string' || !UUID.test(body.orderId)
        || !['cash', 'counter'].includes(body.method)
        || typeof body.idempotencyKey !== 'string' || !IDEMPOTENCY.test(body.idempotencyKey)
        || (body.reference != null && (typeof body.reference !== 'string' || body.reference.length > 120)))
      return NextResponse.json({ error: 'Invalid payment confirmation' }, { status: 400 });

    const { data, error } = await supabase.rpc('confirm_cash_counter_payment', {
      p_restaurant_id: membership.restaurant_id,
      p_order_id: body.orderId,
      p_method: body.method,
      p_reference: body.reference ?? null,
      p_idempotency_key: body.idempotencyKey,
    });
    if (error) return NextResponse.json({ error: 'Payment confirmation rejected' }, { status: 409 });
    return NextResponse.json({ result: data });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Request failed';
    const status = message === 'UNAUTHENTICATED' ? 401 : message === 'FORBIDDEN' ? 403 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
