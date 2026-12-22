import { NextRequest, NextResponse } from 'next/server';
import { rateLimit, rateLimitResponse, rateLimitUnavailableResponse } from '@/lib/security/rate-limit';
import { createAdminClient } from '@/lib/supabase/admin';
import { lookupKhalti } from '@/lib/payments/khalti';
import { isVerifiedKhaltiPayment } from '@/lib/payments/verification.mjs';
import { getAppBaseUrl } from '@/lib/security/urls.mjs';

export const runtime = 'nodejs';

function resultRedirect(status: string) {
  const base = getAppBaseUrl(process.env.APP_BASE_URL);
  return NextResponse.redirect(new URL(`/payment/result?status=${encodeURIComponent(status)}`, base));
}

function onlinePaymentsEnabled(): boolean { return false; }

export async function GET(req: NextRequest) {
  if (!onlinePaymentsEnabled()) return NextResponse.json({ error: 'Online payments are disabled. Please complete digital payments directly at the restaurant counter.' }, { status: 410 });

  const limit = await rateLimit(req, 'payment-callback', 30, 60);
  if (!limit.success) return limit.unavailable ? rateLimitUnavailableResponse() : rateLimitResponse(limit.reset);
  const url = new URL(req.url);
  const pidx = url.searchParams.get('pidx');
  if (!pidx || pidx.length > 200) return resultRedirect('verification_failed');

  try {
    // Lookup/settlement use service-role-only RPCs and run only on the server.
    const admin = createAdminClient();
    const { data: payment, error } = await admin.rpc('find_payment_by_provider_reference', {
      p_provider: 'khalti', p_provider_reference: pidx,
    });
    if (error || !payment?.payment_id) return resultRedirect('verification_failed');

    const verified = await lookupKhalti(pidx);
    if (!isVerifiedKhaltiPayment(verified, pidx, payment.amount_paisa)) {
      return resultRedirect('pending');
    }

    const transactionId = verified.transaction_id || verified.pidx;
    const { error: settleError } = await admin.rpc('settle_verified_payment', {
      p_payment_id: payment.payment_id,
      p_provider: 'khalti',
      p_provider_reference: pidx,
      p_provider_transaction_id: transactionId,
      p_verified_amount_minor: verified.total_amount,
      p_verified_currency: 'NPR',
    });
    if (settleError) throw new Error('Verified payment could not be recorded');
    return resultRedirect('success');
  } catch {
    return resultRedirect('verification_failed');
  }
}
