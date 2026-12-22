import { NextRequest, NextResponse } from 'next/server';
import { rateLimit, rateLimitResponse, rateLimitUnavailableResponse } from '@/lib/security/rate-limit';
import { timingSafeEqual } from 'node:crypto';
import { createAdminClient } from '@/lib/supabase/admin';
import { decodeEsewaCallbackPayload, esewaSignature } from '@/lib/payments/esewa';
import { parseNprAmountToPaisa } from '@/lib/payments/verification.mjs';
import { assertProviderUrl, getAppBaseUrl } from '@/lib/security/urls.mjs';

export const runtime = 'nodejs';

function resultRedirect(status: string) {
  const base = getAppBaseUrl(process.env.APP_BASE_URL);
  return NextResponse.redirect(new URL(`/payment/result?status=${encodeURIComponent(status)}`, base));
}

function safeSignatureMatch(expected: string, received: string) {
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(received, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

function onlinePaymentsEnabled(): boolean { return false; }

export async function GET(req: NextRequest) {
  if (!onlinePaymentsEnabled()) return NextResponse.json({ error: 'Online payments are disabled. Please complete digital payments directly at the restaurant counter.' }, { status: 410 });

  const limit = await rateLimit(req, 'payment-callback', 30, 60);
  if (!limit.success) return limit.unavailable ? rateLimitUnavailableResponse() : rateLimitResponse(limit.reset);
  const encoded = new URL(req.url).searchParams.get('data');
  if (!encoded || encoded.length > 12_000) return resultRedirect('verification_failed');

  try {
    const payload = decodeEsewaCallbackPayload(encoded);
    const secret = process.env.ESEWA_SECRET_KEY;
    const productCode = process.env.ESEWA_PRODUCT_CODE;
    const signedNames = 'total_amount,transaction_uuid,product_code';
    if (!secret || !productCode || payload.signed_field_names !== signedNames
        || typeof payload.signature !== 'string' || payload.product_code !== productCode
        || payload.status !== 'COMPLETE' || typeof payload.transaction_uuid !== 'string'
        || typeof payload.total_amount !== 'string') {
      throw new Error('Invalid eSewa callback payload');
    }

    const message = `total_amount=${payload.total_amount},transaction_uuid=${payload.transaction_uuid},product_code=${payload.product_code}`;
    const expected = esewaSignature(message, secret);
    if (!safeSignatureMatch(expected, payload.signature)) throw new Error('Invalid eSewa signature');

    const admin = createAdminClient();
    const { data: payment, error } = await admin.rpc('find_payment_by_provider_reference', {
      p_provider: 'esewa', p_provider_reference: payload.transaction_uuid,
    });
    const totalPaisa = parseNprAmountToPaisa(payload.total_amount);
    if (error || !payment?.payment_id || totalPaisa === null
        || totalPaisa !== payment.amount_paisa || payment.currency !== 'NPR') {
      throw new Error('Payment amount/reference mismatch');
    }

    // The signed redirect is not sufficient: independently confirm with eSewa status API.
    const statusUrl = assertProviderUrl(process.env.ESEWA_STATUS_URL, 'esewa.com.np', 'https://rc.esewa.com.np/api/epay/transaction/status/');
    statusUrl.searchParams.set('product_code', productCode);
    statusUrl.searchParams.set('total_amount', (payment.amount_paisa / 100).toFixed(2));
    statusUrl.searchParams.set('transaction_uuid', payload.transaction_uuid);
    const statusRes = await fetch(statusUrl, { cache: 'no-store', signal: AbortSignal.timeout(10_000) });
    const status = await statusRes.json() as Record<string, unknown>;
    if (!statusRes.ok || status.status !== 'COMPLETE'
        || status.transaction_uuid !== payload.transaction_uuid
        || parseNprAmountToPaisa(status.total_amount) !== payment.amount_paisa) {
      throw new Error('eSewa status API did not confirm payment');
    }

    const transactionId = String(status.ref_id || payload.transaction_code || payload.transaction_uuid);
    const { error: settleError } = await admin.rpc('settle_verified_payment', {
      p_payment_id: payment.payment_id,
      p_provider: 'esewa',
      p_provider_reference: payload.transaction_uuid,
      p_provider_transaction_id: transactionId,
      p_verified_amount_minor: totalPaisa,
      p_verified_currency: 'NPR',
    });
    if (settleError) throw new Error('Verified payment could not be recorded');
    return resultRedirect('success');
  } catch {
    return resultRedirect('verification_failed');
  }
}
