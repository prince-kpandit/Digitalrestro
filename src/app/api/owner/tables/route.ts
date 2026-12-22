import { NextRequest } from 'next/server';
import { requireMembership } from '@/lib/authz';
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store, max-age=0' };
export async function GET() {
  try {
    const { supabase, membership } = await requireMembership();
    if (membership.role !== 'owner') return Response.json({ error: 'Owner access required.' }, { status: 403, headers });
    const { data, error } = await supabase.from('restaurant_tables').select('id,table_code,display_name,capacity,state').eq('restaurant_id', membership.restaurant_id).order('table_code');
    if (error) return Response.json({ error: 'Could not load tables.' }, { status: 503, headers });
    return Response.json(data ?? [], { headers });
  } catch (e) { const m = e instanceof Error ? e.message : ''; const s = m === 'UNAUTHENTICATED' ? 401 : m === 'FORBIDDEN' ? 403 : 400; return Response.json({ error: 'Unable to load tables.' }, { status: s, headers }); }
}
export async function POST(request: NextRequest) {
  try {
    const { supabase, membership } = await requireMembership();
    if (membership.role !== 'owner') return Response.json({ error: 'Owner access required.' }, { status: 403, headers });
    const raw = await request.text(); if (Buffer.byteLength(raw, 'utf8') > 2048) return Response.json({ error: 'Request too large.' }, { status: 413, headers });
    let b: unknown; try { b = JSON.parse(raw); } catch { return Response.json({ error: 'Invalid JSON.' }, { status: 400, headers }); }
    if (!b || typeof b !== 'object' || Array.isArray(b)) return Response.json({ error: 'Invalid table.' }, { status: 400, headers });
    const x = b as Record<string, unknown>; const code = typeof x.table_code === 'string' ? x.table_code.trim().toUpperCase() : ''; const name = typeof x.display_name === 'string' ? x.display_name.trim() : ''; const capacity = x.capacity;
    if (!/^[A-Z0-9_-]{1,20}$/.test(code) || !name || name.length > 60 || !Number.isInteger(capacity) || (capacity as number) < 1 || (capacity as number) > 30 || Object.keys(x).some(k => !['table_code','display_name','capacity'].includes(k))) return Response.json({ error: 'Enter a valid table code, display name and capacity (1–30).' }, { status: 400, headers });
    const { data, error } = await supabase.rpc('create_owner_restaurant_table', { p_restaurant_id: membership.restaurant_id, p_table_code: code, p_display_name: name, p_capacity: capacity });
    if (error || !data) return Response.json({ error: 'Could not create table. Check that its code is unique.' }, { status: 409, headers });
    return Response.json(data, { status: 201, headers });
  } catch (e) { const m = e instanceof Error ? e.message : ''; const s = m === 'UNAUTHENTICATED' ? 401 : m === 'FORBIDDEN' ? 403 : 400; return Response.json({ error: 'Unable to create table.' }, { status: s, headers }); }
}
