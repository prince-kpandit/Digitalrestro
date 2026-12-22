import { NextResponse } from 'next/server';
import { requireMembership } from '@/lib/authz';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(req: Request) {
  try {
    const { supabase, membership } = await requireMembership();
    if (!['owner', 'manager'].includes(membership.role)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    if (Number(req.headers.get('content-length') || 0) > 8_192) {
      return NextResponse.json({ error: 'Request too large' }, { status: 413 });
    }
    const body = await req.json().catch(() => null);
    if (!body || typeof body.itemId !== 'string' || !UUID.test(body.itemId)
      || typeof body.quantity !== 'number' || !Number.isFinite(body.quantity)
      || body.quantity <= 0 || body.quantity > 100_000_000
      || typeof body.reason !== 'string' || body.reason.trim().length < 3
      || body.reason.trim().length > 300) {
      return NextResponse.json({ error: 'Invalid wastage entry' }, { status: 400 });
    }
    const { data, error } = await supabase.rpc('record_inventory_wastage', {
      p_restaurant_id: membership.restaurant_id,
      p_item_id: body.itemId,
      p_quantity: body.quantity,
      p_reason: body.reason.trim(),
    });
    if (error) return NextResponse.json({ error: 'Wastage entry rejected' }, { status: 400 });
    return NextResponse.json(data, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Request failed';
    return NextResponse.json({ error: message }, { status: message === 'UNAUTHENTICATED' ? 401 : 400 });
  }
}
