import { NextRequest } from 'next/server';
import { requireMembership } from '@/lib/authz';
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store, max-age=0' };
export async function GET() {
  try {
    const { supabase, membership } = await requireMembership();
    if (!['owner','manager','staff'].includes(membership.role)) return Response.json({ error: 'Staff access required.' }, { status: 403, headers });
    const { data, error } = await supabase.from('table_reservations').select('id,customer_name,customer_email,guest_count,starts_at,ends_at,note,status,confirmation_code,restaurant_tables(display_name,table_code)').eq('restaurant_id', membership.restaurant_id).order('starts_at', { ascending: true }).limit(200);
    if (error) return Response.json({ error: 'Could not load reservations. Apply migration 0031.' }, { status: 503, headers });
    return Response.json(data ?? [], { headers });
  } catch (e) { const m = e instanceof Error ? e.message : ''; const status = m === 'UNAUTHENTICATED' ? 401 : 403; return Response.json({ error: 'Unable to load reservations.' }, { status, headers }); }
}
export async function PATCH(request: NextRequest) {
  try {
    const { supabase, membership } = await requireMembership();
    if (!['owner','manager'].includes(membership.role)) return Response.json({ error: 'Owner or manager access required.' }, { status: 403, headers });
    const raw = await request.text(); if (Buffer.byteLength(raw, 'utf8') > 2048) return Response.json({ error: 'Request too large.' }, { status: 413, headers });
    let body: unknown; try { body = JSON.parse(raw); } catch { return Response.json({ error: 'Invalid JSON.' }, { status: 400, headers }); }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return Response.json({ error: 'Invalid update.' }, { status: 400, headers });
    const x = body as Record<string, unknown>;
    if (Object.keys(x).some(k => !['reservationId','status'].includes(k)) || typeof x.reservationId !== 'string' || !/^[0-9a-f-]{36}$/i.test(x.reservationId) || !['confirmed','rejected','cancelled','completed','no_show'].includes(String(x.status))) return Response.json({ error: 'Invalid reservation update.' }, { status: 400, headers });
    const { data, error } = await supabase.rpc('update_table_reservation_status', { p_reservation_id: x.reservationId, p_status: x.status });
    if (error || !data) return Response.json({ error: 'Reservation could not be updated. It may already be closed.' }, { status: 409, headers });
    return Response.json({ success: true }, { headers });
  } catch (e) { const m = e instanceof Error ? e.message : ''; const status = m === 'UNAUTHENTICATED' ? 401 : 403; return Response.json({ error: 'Unable to update reservation.' }, { status, headers }); }
}
