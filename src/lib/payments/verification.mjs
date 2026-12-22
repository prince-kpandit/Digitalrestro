/**
 * @typedef {{ pidx?: unknown, status?: unknown, total_amount?: unknown }} KhaltiLookup
 */

/**
 * Validate the provider lookup against the exact payment intent.
 * @param {KhaltiLookup} response
 * @param {string} expectedPidx
 * @param {number} expectedAmountPaisa
 */
export function isVerifiedKhaltiPayment(response, expectedPidx, expectedAmountPaisa) {
  return typeof response.pidx === 'string'
    && response.pidx === expectedPidx
    && response.status === 'Completed'
    && Number.isSafeInteger(response.total_amount)
    && response.total_amount > 0
    && response.total_amount === expectedAmountPaisa
    && Number.isSafeInteger(expectedAmountPaisa)
    && expectedAmountPaisa > 0;
}

/**
 * Parse provider currency values without accepting exponent notation or malformed grouping.
 * @param {unknown} value
 * @returns {number | null}
 */
export function parseNprAmountToPaisa(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const raw = String(value).trim();
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(raw)) return null;
  const numeric = Number(raw.replace(/,/g, ''));
  if (!Number.isFinite(numeric) || numeric <= 0) return null;
  const paisa = Math.round(numeric * 100);
  if (!Number.isSafeInteger(paisa) || Math.abs(numeric * 100 - paisa) > 1e-7) return null;
  return paisa;
}

/**
 * Decode an eSewa callback without Buffer's permissive base64 behavior.
 * @param {string} encoded
 * @returns {Record<string, unknown>}
 */
export function decodeEsewaCallbackPayload(encoded) {
  if (!encoded || encoded.length > 12_000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded) || encoded.length % 4 !== 0) {
    throw new Error('Invalid eSewa callback encoding');
  }
  const bytes = Buffer.from(encoded, 'base64');
  if (bytes.length > 9_000 || bytes.toString('base64') !== encoded) {
    throw new Error('Invalid eSewa callback encoding');
  }
  const raw = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  const payload = JSON.parse(raw);
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('Invalid eSewa callback payload');
  }
  return payload;
}
