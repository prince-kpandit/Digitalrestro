import { NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { rateLimit, rateLimitResponse, rateLimitUnavailableResponse } from '@/lib/security/rate-limit';
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store, max-age=0' };
export async function GET(request: NextRequest) {
  const limited = await rateLimit(request, 'public-reservation-availability', 30, 900);
  if (limited.unavailable) return rateLimitUnavailableResponse();
  if (!limited.success) return rateLimitResponse(limited.reset);
  const slug = request.nextUrl.searchParams.get('slug') ?? '';
  const date = request.nextUrl.searchParams.get('date') ?? '';
  const guests = Number(request.nextUrl.searchParams.get('guests'));
  if (!/^[a-z0-9-]{1,80}$/.test(slug) || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isInteger(guests) || guests < 1 || guests > 30) {
    return Response.json({ error: 'Choose a valid date and guest count.' }, { status: 400, headers });
  }
  try {
    const admin = createAdminClient();
    const { data, error } = await admin.rpc('get_public_reservation_availability', { p_slug: slug, p_local_date: date, p_guest_count: guests });
    if (error || !data) return Response.json({ error: 'Availability is temporarily unavailable.' }, { status: 503, headers });
    return Response.json(data, { headers });
  } catch { return Response.json({ error: 'Availability is temporarily unavailable.' }, { status: 503, headers }); }
}
