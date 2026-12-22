import { NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { rateLimit, rateLimitResponse, rateLimitUnavailableResponse } from '@/lib/security/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const limit = await rateLimit(request, 'public-menu', 60, 60);
  if (!limit.success) return limit.unavailable ? rateLimitUnavailableResponse() : rateLimitResponse(limit.reset);

  const slug = request.nextUrl.searchParams.get('slug')?.toLowerCase() ?? '';
  const token = request.nextUrl.searchParams.get('token') ?? '';
  if (!/^[a-z0-9-]{1,80}$/.test(slug) || !/^[a-f0-9]{48}$/.test(token)) {
    return Response.json({ error: 'Invalid QR code.' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
  }

  const admin = createAdminClient();
  const { data, error } = await admin.rpc('get_public_qr_menu', { p_slug: slug, p_qr_token: token });
  if (error || !data) return Response.json({ error: 'QR code is invalid or no longer active.' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  return Response.json(data, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } });
}
