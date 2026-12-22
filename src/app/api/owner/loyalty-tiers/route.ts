import { NextResponse } from 'next/server';
import { requireMembership } from '@/lib/authz';
export const dynamic = 'force-dynamic';
export async function GET() {
  try {
    const { supabase, membership } = await requireMembership();
    if (!['owner', 'manager'].includes(membership.role)) return NextResponse.json({ error: 'Manager access required.' }, { status: 403 });
    const { data, error } = await supabase.from('loyalty_membership_tiers').select('id,name,description,min_lifetime_points,sort_order,is_active').eq('restaurant_id', membership.restaurant_id).order('sort_order').order('min_lifetime_points');
    if (error) return NextResponse.json({ error: 'Could not load membership tiers.' }, { status: 503 });
    return NextResponse.json({ tiers: data }, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } });
  } catch (error) { const message = error instanceof Error ? error.message : ''; return NextResponse.json({ error: 'Unable to load tiers.' }, { status: message === 'UNAUTHENTICATED' ? 401 : 403 }); }
}
export async function POST(request: Request) {
  try {
    const { supabase, membership } = await requireMembership();
    if (!['owner', 'manager'].includes(membership.role)) return NextResponse.json({ error: 'Manager access required.' }, { status: 403 });
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    if (!body || typeof body.name !== 'string' || body.name.trim().length < 2 || body.name.trim().length > 40 || typeof body.minLifetimePoints !== 'number' || !Number.isInteger(body.minLifetimePoints) || body.minLifetimePoints < 0 || body.minLifetimePoints > 100000000 || (body.description !== undefined && (typeof body.description !== 'string' || body.description.length > 240)) || (body.sortOrder !== undefined && (typeof body.sortOrder !== 'number' || !Number.isInteger(body.sortOrder) || body.sortOrder < 0 || body.sortOrder > 1000)) || (body.isActive !== undefined && typeof body.isActive !== 'boolean')) return NextResponse.json({ error: 'Invalid membership tier.' }, { status: 400 });
    const row = { restaurant_id: membership.restaurant_id, name: body.name.trim(), description: typeof body.description === 'string' ? body.description : '', min_lifetime_points: body.minLifetimePoints, sort_order: typeof body.sortOrder === 'number' ? body.sortOrder : 0, is_active: typeof body.isActive === 'boolean' ? body.isActive : true };
    const query = typeof body.id === 'string' && /^[0-9a-f-]{36}$/i.test(body.id) ? supabase.from('loyalty_membership_tiers').update(row).eq('id', body.id).eq('restaurant_id', membership.restaurant_id) : supabase.from('loyalty_membership_tiers').insert(row);
    const { data, error } = await query.select('id,name,description,min_lifetime_points,sort_order,is_active').single();
    if (error || !data) return NextResponse.json({ error: 'Could not save tier. Tier names must be unique per restaurant.' }, { status: 409 });
    return NextResponse.json({ tier: data }, { status: 201, headers: { 'Cache-Control': 'private, no-store, max-age=0' } });
  } catch (error) { const message = error instanceof Error ? error.message : ''; return NextResponse.json({ error: 'Unable to save tier.' }, { status: message === 'UNAUTHENTICATED' ? 401 : 403 }); }
}
