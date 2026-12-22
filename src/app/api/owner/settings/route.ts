import { NextRequest } from 'next/server';
import { requireMembership } from '@/lib/authz';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store, max-age=0' };
const allowed = ['name', 'description', 'phone', 'address', 'logo_url', 'cover_url', 'primary_color', 'secondary_color', 'timezone', 'opening_hours', 'is_accepting_orders', 'reservation_duration_minutes'] as const;
const validColor = (v: unknown) => typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v);
function validHours(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const days = ['mon','tue','wed','thu','fri','sat','sun'];
  return days.every(day => {
    const d = (value as Record<string, unknown>)[day];
    if (!d || typeof d !== 'object' || Array.isArray(d)) return false;
    const x = d as Record<string, unknown>;
    return typeof x.closed === 'boolean' && typeof x.open === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(x.open)
      && typeof x.close === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(x.close);
  });
}
export async function GET() {
  try {
    const { supabase, membership } = await requireMembership();
    if (membership.role !== 'owner') return Response.json({ error: 'Owner access required.' }, { status: 403, headers });
    const { data, error } = await supabase.from('restaurants').select('id,name,slug,description,phone,address,logo_url,cover_url,primary_color,secondary_color,timezone,opening_hours,is_accepting_orders,reservation_duration_minutes,pan_vat_number').eq('id', membership.restaurant_id).single();
    if (error || !data) return Response.json({ error: 'Restaurant settings unavailable. Apply migration 0018.' }, { status: 503, headers });
    return Response.json(data, { headers });
  } catch (e) { const m = e instanceof Error ? e.message : ''; const s = m === 'UNAUTHENTICATED' ? 401 : m === 'FORBIDDEN' ? 403 : 400; return Response.json({ error: s === 401 ? 'Sign in required.' : 'Unable to load settings.' }, { status: s, headers }); }
}
export async function PATCH(request: NextRequest) {
  try {
    const { supabase, membership } = await requireMembership();
    if (membership.role !== 'owner') return Response.json({ error: 'Owner access required.' }, { status: 403, headers });
    const raw = await request.text(); if (Buffer.byteLength(raw, 'utf8') > 12000) return Response.json({ error: 'Request too large.' }, { status: 413, headers });
    let body: unknown; try { body = JSON.parse(raw); } catch { return Response.json({ error: 'Invalid JSON.' }, { status: 400, headers }); }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return Response.json({ error: 'Invalid settings.' }, { status: 400, headers });
    const input = body as Record<string, unknown>; const patch: Record<string, unknown> = {};
    for (const key of allowed) if (Object.hasOwn(input, key)) patch[key] = input[key];
    if (!Object.keys(patch).length || Object.keys(input).some(k => !(allowed as readonly string[]).includes(k))) return Response.json({ error: 'Unsupported or empty settings update.' }, { status: 400, headers });
    for (const key of ['name','description','phone','address','timezone','logo_url','cover_url'] as const) if (key in patch && (typeof patch[key] !== 'string' || (patch[key] as string).length > ({name:120,description:1000,phone:40,address:300,timezone:80,logo_url:2048,cover_url:2048}[key]))) return Response.json({ error: `Invalid ${key}.` }, { status: 400, headers });
    if ('name' in patch && !(patch.name as string).trim()) return Response.json({ error: 'Restaurant name is required.' }, { status: 400, headers });
    for (const key of ['primary_color','secondary_color'] as const) if (key in patch && !validColor(patch[key])) return Response.json({ error: `Invalid ${key}.` }, { status: 400, headers });
    if ('opening_hours' in patch && !validHours(patch.opening_hours)) return Response.json({ error: 'Opening hours must define all seven days.' }, { status: 400, headers });
    if ('is_accepting_orders' in patch && typeof patch.is_accepting_orders !== 'boolean') return Response.json({ error: 'Invalid ordering availability.' }, { status: 400, headers });
    if ('reservation_duration_minutes' in patch && (!Number.isInteger(patch.reservation_duration_minutes) || Number(patch.reservation_duration_minutes) < 30 || Number(patch.reservation_duration_minutes) > 240)) return Response.json({ error: 'Reservation duration must be 30–240 minutes.' }, { status: 400, headers });
    const { data, error } = await supabase.rpc('update_owner_restaurant_settings', { p_restaurant_id: membership.restaurant_id, p_settings: patch });
    if (error || !data) return Response.json({ error: 'Could not save restaurant settings.' }, { status: 503, headers });
    const { data: refreshed, error: readError } = await supabase.from('restaurants').select('id,name,slug,description,phone,address,logo_url,cover_url,primary_color,secondary_color,timezone,opening_hours,is_accepting_orders,reservation_duration_minutes,pan_vat_number').eq('id', membership.restaurant_id).single();
    if (readError || !refreshed) return Response.json({ error: 'Settings saved but could not reload.' }, { status: 503, headers });
    return Response.json(refreshed, { headers });
  } catch (e) { const m = e instanceof Error ? e.message : ''; const s = m === 'UNAUTHENTICATED' ? 401 : m === 'FORBIDDEN' ? 403 : 400; return Response.json({ error: s === 401 ? 'Sign in required.' : 'Unable to save settings.' }, { status: s, headers }); }
}
