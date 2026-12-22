import { NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { rateLimit, rateLimitResponse, rateLimitUnavailableResponse } from '@/lib/security/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const limit = await rateLimit(request, 'public-review', 5, 3600);
  if (!limit.success) return limit.unavailable ? rateLimitUnavailableResponse() : rateLimitResponse(limit.reset);
  let input: unknown;
  try { input = await request.json(); } catch { return Response.json({ error: 'Invalid JSON.' }, { status: 400 }); }
  if (!input || typeof input !== 'object' || Array.isArray(input)) return Response.json({ error: 'Invalid review.' }, { status: 400 });
  const body = input as Record<string, unknown>;
  const slug = typeof body.slug === 'string' ? body.slug.toLowerCase() : '';
  const token = typeof body.token === 'string' ? body.token : '';
  const orderId = typeof body.orderId === 'string' ? body.orderId : '';
  const rating = body.rating;
  const comment = body.comment === undefined ? '' : body.comment;
  if (!/^[a-z0-9-]{1,80}$/.test(slug) || !/^[a-f0-9]{48}$/.test(token)
      || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(orderId)
      || typeof rating !== 'number' || !Number.isInteger(rating) || rating < 1 || rating > 5
      || typeof comment !== 'string' || comment.length > 500) {
    return Response.json({ error: 'Please check your review.' }, { status: 400 });
  }
  try {
    const { data, error } = await createAdminClient().rpc('submit_public_order_review', {
      p_slug: slug, p_qr_token: token, p_order_id: orderId, p_rating: rating, p_comment: comment,
    });
    if (error) {
      if (/already submitted/i.test(error.message)) return Response.json({ error: 'A review has already been submitted for this order.' }, { status: 409 });
      if (/after service|not found/i.test(error.message)) return Response.json({ error: 'Review is available after your order is served.' }, { status: 403 });
      return Response.json({ error: 'Review could not be submitted.' }, { status: 400 });
    }
    return Response.json(data, { status: 201, headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return Response.json({ error: 'Review service temporarily unavailable.' }, { status: 503 });
  }
}
