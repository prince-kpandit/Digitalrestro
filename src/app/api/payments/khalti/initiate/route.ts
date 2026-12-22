import { NextRequest, NextResponse } from 'next/server';
import { rateLimit, rateLimitResponse, rateLimitUnavailableResponse } from '@/lib/security/rate-limit';
import { createClient } from '@/lib/supabase/server';
import { initiateKhalti } from '@/lib/payments/khalti';
import { getAppBaseUrl } from '@/lib/security/urls.mjs';
import { readJsonBody } from '@/lib/security/request-body.mjs';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function onlinePaymentsEnabled(): boolean { return false; }

export async function POST(req: NextRequest) {
  if (!onlinePaymentsEnabled()) return NextResponse.json({ error: 'Online payments are disabled. Please pay cash or visit the restaurant counter for digital payments.' }, { status: 410 });

  const limit = await rateLimit(req, 'payment-initiate', 10, 600);
  if (!limit.success) return limit.unavailable ? rateLimitUnavailableResponse() : rateLimitResponse(limit.reset);
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const parsed = await readJsonBody(req, 8_192);
  if (!parsed.ok) return NextResponse.json(
    { error: parsed.reason === 'too_large' ? 'Request too large' : 'Invalid JSON' },
    { status: parsed.reason === 'too_large' ? 413 : 400 },
  );
  const body = parsed.value as { orderId?: unknown } | null;
  if (!body || typeof body.orderId !== 'string' || !UUID.test(body.orderId))
    return NextResponse.json({ error: 'Valid orderId required' }, { status: 400 });
  const { data: intent, error } = await supabase.rpc('create_payment_intent', {
    p_order_id: body.orderId, p_provider: 'khalti',
  });
  if (error || !intent?.payment_id || !intent?.amount_paisa)
    return NextResponse.json({ error: 'Unable to create payment' }, { status: 400 });
  try {
    const baseUrl = getAppBaseUrl(process.env.APP_BASE_URL);
    const result = await initiateKhalti({ amountPaisa: intent.amount_paisa,
      purchaseOrderId: intent.payment_id, purchaseOrderName: `Restaurant order ${body.orderId.slice(0, 8)}`,
      returnUrl: `${baseUrl}/api/payments/khalti/verify`, websiteUrl: baseUrl });
    const { error: saveError } = await supabase.rpc('attach_payment_provider_reference', {
      p_payment_id: intent.payment_id, p_provider_reference: result.pidx,
    });
    if (saveError) throw new Error('Could not save provider reference');
    return NextResponse.json({ paymentUrl: result.payment_url });
  } catch (e) {
    return NextResponse.json({ error: 'Payment initiation failed. Please try again.' }, { status: 502 });
  }
}
