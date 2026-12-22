import { NextResponse } from 'next/server';
import { requireMembership } from '@/lib/authz';
export async function POST(req: Request) {
  try {
    const { supabase, membership } = await requireMembership();
    if (!['owner', 'manager'].includes(membership.role)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    if (Number(req.headers.get('content-length') || 0) > 8_192) return NextResponse.json({ error: 'Request too large' }, { status: 413 });
    const b = await req.json().catch(() => null);
    if (!b || !['utilities', 'rent', 'salary', 'maintenance', 'transport', 'other'].includes(b.category)
        || !Number.isSafeInteger(b.amountPaisa) || b.amountPaisa <= 0 || b.amountPaisa > 100000000000
        || (b.description !== undefined && b.description !== null && typeof b.description !== 'string'))
      return NextResponse.json({ error: 'Invalid expense' }, { status: 400 });
    const { data, error } = await supabase.rpc('create_restaurant_expense', {
      p_restaurant_id: membership.restaurant_id, p_category: b.category,
      p_amount_paisa: b.amountPaisa, p_description: typeof b.description === 'string' ? b.description.slice(0, 500) : null,
    });
    if (error) return NextResponse.json({ error: 'Could not record expense' }, { status: 400 });
    return NextResponse.json({ expense: data });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Request failed';
    return NextResponse.json({ error: message }, { status: message === 'UNAUTHENTICATED' ? 401 : 400 });
  }
}
