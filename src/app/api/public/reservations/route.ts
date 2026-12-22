import { NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { rateLimit, rateLimitResponse, rateLimitUnavailableResponse } from '@/lib/security/rate-limit';
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store, max-age=0' };
export async function POST(request: NextRequest) {
  const limited = await rateLimit(request, 'public-reservation', 4, 900);
  if (limited.unavailable) return rateLimitUnavailableResponse();
  if (!limited.success) return rateLimitResponse(limited.reset);
  const raw = await request.text();
  if (Buffer.byteLength(raw, 'utf8') > 4096) return Response.json({ error: 'Request too large.' }, { status: 413, headers });
  let body: unknown; try { body = JSON.parse(raw); } catch { return Response.json({ error: 'Invalid JSON.' }, { status: 400, headers }); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return Response.json({ error: 'Invalid reservation.' }, { status: 400, headers });
  const x = body as Record<string, unknown>;
  const slug = typeof x.slug === 'string' ? x.slug.toLowerCase() : '';
  const startsAt = typeof x.startsAt === 'string' ? new Date(x.startsAt) : new Date(NaN);
  const guests = x.guestCount;
  const name = typeof x.customerName === 'string' ? x.customerName.trim() : '';
  const email = typeof x.customerEmail === 'string' ? x.customerEmail.trim().toLowerCase() : '';
  const note = x.note === undefined || x.note === '' ? null : x.note;
  if (!/^[a-z0-9-]{1,80}$/.test(slug) || !Number.isFinite(startsAt.getTime()) || !Number.isInteger(guests) || Number(guests) < 1 || Number(guests) > 30 || name.length < 2 || name.length > 100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || (note !== null && (typeof note !== 'string' || note.length > 500)) || Object.keys(x).some(k => !['slug','startsAt','guestCount','customerName','customerEmail','note'].includes(k))) {
    return Response.json({ error: 'Please check your name, email, date, time and guest count.' }, { status: 400, headers });
  }
  try {
    const admin = createAdminClient();
    const { data, error } = await admin.rpc('create_public_table_reservation', { p_slug: slug, p_starts_at: startsAt.toISOString(), p_guest_count: guests, p_customer_name: name, p_customer_email: email, p_note: note });
    if (error || !data) {
      const message = error?.message ?? '';
      if (/no table available/i.test(message)) return Response.json({ error: 'No table is available for that time. Please choose another time.' }, { status: 409, headers });
      if (/30 minutes to 90 days|within restaurant opening hours|closed on the selected date/i.test(message)) return Response.json({ error: "Choose an available time during the restaurant's opening hours, at least 30 minutes from now and within 90 days." }, { status: 400, headers });
      return Response.json({ error: 'Could not create reservation. Please try another time.' }, { status: 503, headers });
    }
    return Response.json(data, { status: 201, headers });
  } catch { return Response.json({ error: 'Reservation service is temporarily unavailable.' }, { status: 503, headers }); }
}
