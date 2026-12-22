import { NextResponse } from 'next/server';
import { requireMembership } from '@/lib/authz';

export async function POST(req: Request) {
  try {
    const { supabase, membership } = await requireMembership();
    if (!['owner', 'manager'].includes(membership.role)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    if (Number(req.headers.get('content-length') || 0) > 8_192) return NextResponse.json({ error: 'Request too large' }, { status: 413 });
    const b = await req.json().catch(() => null);
    if (!b || typeof b.name !== 'string' || b.name.trim().length < 2 || b.name.trim().length > 100
        || !['kg', 'g', 'l', 'ml', 'pcs', 'pack'].includes(b.unit)
        || !Number.isFinite(b.quantity) || b.quantity < 0 || b.quantity > 100000000
        || !Number.isFinite(b.reorderLevel) || b.reorderLevel < 0 || b.reorderLevel > 100000000
        || !Number.isSafeInteger(b.unitCostPaisa) || b.unitCostPaisa < 0)
      return NextResponse.json({ error: 'Invalid ingredient details' }, { status: 400 });
    const { data, error } = await supabase.rpc('create_inventory_item', {
      p_restaurant_id: membership.restaurant_id, p_name: b.name.trim(), p_unit: b.unit,
      p_opening_quantity: b.quantity, p_reorder_level: b.reorderLevel, p_unit_cost_paisa: b.unitCostPaisa,
    });
    if (error) return NextResponse.json({ error: 'Could not create inventory item' }, { status: 400 });
    return NextResponse.json({ item: data });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Request failed';
    return NextResponse.json({ error: message }, { status: message === 'UNAUTHENTICATED' ? 401 : 400 });
  }
}
