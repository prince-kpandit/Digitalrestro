import { assertProviderUrl } from '@/lib/security/urls.mjs';

export async function initiateKhalti(input: {
  amountPaisa: number; purchaseOrderId: string; purchaseOrderName: string; returnUrl: string; websiteUrl: string;
}) {
  const key = process.env.KHALTI_SECRET_KEY;
  if (!key) throw new Error("Khalti merchant key is not configured");
  const base = assertProviderUrl(process.env.KHALTI_API_BASE, 'khalti.com', 'https://dev.khalti.com/api/v2').toString().replace(/\/$/, "");
  const response = await fetch(`${base}/epayment/initiate/`, {
    method: "POST",
    headers: { Authorization: `Key ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      return_url: input.returnUrl, website_url: input.websiteUrl, amount: input.amountPaisa,
      purchase_order_id: input.purchaseOrderId, purchase_order_name: input.purchaseOrderName
    }),
    cache: "no-store", signal: AbortSignal.timeout(10_000)
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || !body.pidx || !body.payment_url) throw new Error("Khalti payment initiation failed");
  return body as { pidx: string; payment_url: string; [key: string]: unknown };
}

export async function lookupKhalti(pidx: string) {
  const key = process.env.KHALTI_SECRET_KEY;
  if (!key) throw new Error("Khalti merchant key is not configured");
  const base = assertProviderUrl(process.env.KHALTI_API_BASE, 'khalti.com', 'https://dev.khalti.com/api/v2').toString().replace(/\/$/, "");
  const response = await fetch(`${base}/epayment/lookup/`, {
    method: "POST", headers: { Authorization: `Key ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ pidx }), cache: "no-store", signal: AbortSignal.timeout(10_000)
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error("Khalti payment lookup failed");
  return body as { pidx: string; status: string; total_amount: number; transaction_id?: string };
}
