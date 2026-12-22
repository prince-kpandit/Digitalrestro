import { NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { rateLimit, rateLimitResponse, rateLimitUnavailableResponse } from '@/lib/security/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const limit = await rateLimit(request, 'public-offers', 30, 60);
  if (!limit.success) return limit.unavailable ? rateLimitUnavailableResponse() : rateLimitResponse(limit.reset);
  const slug = request.nextUrl.searchParams.get('slug')?.toLowerCase() ?? '';
  const token = request.nextUrl.searchParams.get('token') ?? '';
  if (!/^[a-z0-9-]{1,80}$/.test(slug) || !/^[a-f0-9]{48}$/.test(token)) {
    return Response.json({ error: 'Invalid offer request.' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
  }
  try {
    const { data, error } = await createAdminClient().rpc('get_public_qr_offers', { p_slug: slug, p_qr_token: token });
    if (error || !data) return Response.json({ error: 'Offers unavailable.' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
    return Response.json({ offers: data }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch {
    return Response.json({ error: 'Offers temporarily unavailable.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
