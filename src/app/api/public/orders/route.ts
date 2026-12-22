import { NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { rateLimit, rateLimitResponse, rateLimitUnavailableResponse } from '@/lib/security/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_BODY_BYTES = 12 * 1024;

export async function POST(request: NextRequest) {
  const limit = await rateLimit(request, 'public-order', 5, 600);
  if (!limit.success) return limit.unavailable ? rateLimitUnavailableResponse() : rateLimitResponse(limit.reset);

  const contentLength = Number(request.headers.get('content-length') ?? 0);
  if (contentLength > MAX_BODY_BYTES) return Response.json({ error: 'Request too large.' }, { status: 413 });

  let body: unknown;
  try {
    const raw = await request.text();
    if (Buffer.byteLength(raw, 'utf8') > MAX_BODY_BYTES) return Response.json({ error: 'Request too large.' }, { status: 413 });
    body = JSON.parse(raw);
  } catch {
    return Response.json({ error: 'Invalid JSON.' }, { status: 400 });
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) return Response.json({ error: 'Invalid request.' }, { status: 400 });
  const input = body as Record<string, unknown>;
  const slug = typeof input.slug === 'string' ? input.slug.toLowerCase() : '';
  const token = typeof input.token === 'string' ? input.token : '';
  const idempotencyKey = typeof input.idempotencyKey === 'string' ? input.idempotencyKey : '';
  const items = input.items;
  const note = input.note === undefined ? null : input.note;
  const paymentMethod = input.paymentMethod === undefined ? 'cash' : input.paymentMethod;
  const couponCode = input.couponCode === undefined || input.couponCode === null || input.couponCode === '' ? null : input.couponCode;

  if (!/^[a-z0-9-]{1,80}$/.test(slug) || !/^[a-f0-9]{48}$/.test(token)
      || !/^[A-Za-z0-9_-]{16,100}$/.test(idempotencyKey)
      || !Array.isArray(items) || items.length < 1 || items.length > 30
      || (note !== null && (typeof note !== 'string' || note.length > 500))
      || (paymentMethod !== 'cash' && paymentMethod !== 'counter')
      || (couponCode !== null && (typeof couponCode !== 'string' || !/^[A-Za-z0-9_-]{3,24}$/.test(couponCode)))) {
    return Response.json({ error: 'Please check your order details.' }, { status: 400 });
  }

  const normalizedItems: Array<{ menu_item_id: string; quantity: number; variant_id: string | null; addon_ids: string[]; notes: string | null }> = [];
  const seen = new Set<string>();
  for (const item of items) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return Response.json({ error: 'Invalid item.' }, { status: 400 });
    const row = item as Record<string, unknown>;
    const variantId = row.variantId === undefined || row.variantId === null || row.variantId === '' ? null : row.variantId;
    const addonIds = row.addonIds === undefined ? [] : row.addonIds;
    const lineNote = row.notes === undefined || row.notes === null ? null : row.notes;
    if (typeof row.menuItemId !== 'string' || !/^[0-9a-f-]{36}$/i.test(row.menuItemId)
        || !Number.isInteger(row.quantity) || Number(row.quantity) < 1 || Number(row.quantity) > 20
        || (variantId !== null && (typeof variantId !== 'string' || !/^[0-9a-f-]{36}$/i.test(variantId)))
        || !Array.isArray(addonIds) || addonIds.length > 10 || addonIds.some((id) => typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id))
        || new Set(addonIds).size !== addonIds.length
        || (lineNote !== null && (typeof lineNote !== 'string' || lineNote.length > 250))
        || seen.has(row.menuItemId)) {
      return Response.json({ error: 'Invalid or duplicate item.' }, { status: 400 });
    }
    seen.add(row.menuItemId);
    normalizedItems.push({ menu_item_id: row.menuItemId, quantity: Number(row.quantity), variant_id: variantId as string | null, addon_ids: addonIds as string[], notes: lineNote as string | null });
  }

  const admin = createAdminClient();
  const { data, error } = await admin.rpc('create_public_qr_order_with_payment_method', {
    p_slug: slug,
    p_qr_token: token,
    p_idempotency_key: idempotencyKey,
    p_items: normalizedItems,
    p_customer_note: note,
    p_payment_method: paymentMethod,
    p_coupon_code: couponCode,
  });
  if (error || !data) {
    const message = error?.message ?? '';
    if (/not accepting new orders/i.test(message)) return Response.json({ error: 'This restaurant is not accepting new orders right now.' }, { status: 409 });
    if (/unavailable/i.test(message)) return Response.json({ error: 'Some items are no longer available. Refresh the menu.' }, { status: 409 });
    if (/coupon|minimum order|usage limit/i.test(message)) return Response.json({ error: message }, { status: 409 });
    if (/invalid|too long|duplicate/i.test(message)) return Response.json({ error: 'Please refresh the menu and check your order.' }, { status: 400 });
    return Response.json({ error: 'We could not place your order. Please try again.' }, { status: 500 });
  }
  return Response.json(data, { status: 201, headers: { 'Cache-Control': 'no-store' } });
}
