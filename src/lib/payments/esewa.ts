import { createHmac } from "node:crypto";
import { assertProviderUrl } from '@/lib/security/urls.mjs';
export { decodeEsewaCallbackPayload } from './verification.mjs';

export function esewaSignature(message: string, secret: string) {
  return createHmac("sha256", secret).update(message).digest("base64");
}

export function buildEsewaForm(input: {
  amount: number; transactionUuid: string; successUrl: string; failureUrl: string;
}) {
  const productCode = process.env.ESEWA_PRODUCT_CODE;
  const secret = process.env.ESEWA_SECRET_KEY;
  if (!productCode || !secret) throw new Error("eSewa merchant credentials are not configured");
  const amount = (input.amount / 100).toFixed(2);
  const fields = {
    amount,
    tax_amount: "0",
    total_amount: amount,
    transaction_uuid: input.transactionUuid,
    product_code: productCode,
    product_service_charge: "0",
    product_delivery_charge: "0",
    success_url: input.successUrl,
    failure_url: input.failureUrl,
    signed_field_names: "total_amount,transaction_uuid,product_code"
  };
  const message = `total_amount=${fields.total_amount},transaction_uuid=${fields.transaction_uuid},product_code=${fields.product_code}`;
  return { action: assertProviderUrl(process.env.ESEWA_FORM_URL, 'esewa.com.np', 'https://rc-epay.esewa.com.np/api/epay/main/v2/form').toString(),
    fields: { ...fields, signature: esewaSignature(message, secret) } };
}
