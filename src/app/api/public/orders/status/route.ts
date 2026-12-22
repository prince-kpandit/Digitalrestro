import { NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { rateLimit, rateLimitResponse, rateLimitUnavailableResponse } from '@/lib/security/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const limit = await rateLimit(request, 'public-order-status', 30, 60);
  if (!limit.success) return limit.unavailable ? rateLimitUnavailableResponse() : rateLimitResponse(limit.reset);

  const slug = request.nextUrl.searchParams.get('slug')?.toLowerCase() ?? '';
  const token = request.nextUrl.searchParams.get('token') ?? '';
  const orderId = request.nextUrl.searchParams.get('orderId') ?? '';
  if (!/^[a-z0-9-]{1,80}$/.test(slug) || !/^[a-f0-9]{48}$/.test(token)
      || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(orderId)) {
    return Response.json({ error: 'Invalid tracking request.' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
  }

  try {
    const admin = createAdminClient();
    const { data, error } = await admin.rpc('get_public_qr_order_status', {
      p_slug: slug, p_qr_token: token, p_order_id: orderId,
    });
    if (error || !data) return Response.json({ error: 'Order not found.' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
    return Response.json(data, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } });
  } catch {
    return Response.json({ error: 'Tracking is temporarily unavailable.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
