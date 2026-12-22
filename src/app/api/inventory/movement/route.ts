import { NextResponse } from 'next/server';
import { requireMembership } from '@/lib/authz';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export async function POST(req: Request) {
  try {
    const { supabase, membership } = await requireMembership();
    if (!['owner', 'manager'].includes(membership.role)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    if (Number(req.headers.get('content-length') || 0) > 8_192) return NextResponse.json({ error: 'Request too large' }, { status: 413 });
    const b = await req.json().catch(() => null);
    if (!b || typeof b.itemId !== 'string' || !UUID.test(b.itemId) || !Number.isFinite(b.quantity)
        || b.quantity <= 0 || b.quantity > 100000000 || !['in', 'out'].includes(b.direction)
        || typeof b.reason !== 'string' || !b.reason.trim() || b.reason.length > 500)
      return NextResponse.json({ error: 'Invalid stock movement' }, { status: 400 });
    const { data, error } = await supabase.rpc('record_inventory_movement', {
      p_restaurant_id: membership.restaurant_id, p_item_id: b.itemId,
      p_quantity: b.quantity, p_direction: b.direction, p_reason: b.reason.trim(),
    });
    if (error) return NextResponse.json({ error: 'Stock movement rejected' }, { status: 400 });
    return NextResponse.json(data);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Request failed';
    return NextResponse.json({ error: message }, { status: message === 'UNAUTHENTICATED' ? 401 : 400 });
  }
}
