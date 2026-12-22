export type KhaltiLookup = {
  pidx?: unknown;
  status?: unknown;
  total_amount?: unknown;
};

export function isVerifiedKhaltiPayment(
  response: KhaltiLookup,
  expectedPidx: string,
  expectedAmountPaisa: number,
): boolean;

export function parseNprAmountToPaisa(value: unknown): number | null;

export function decodeEsewaCallbackPayload(encoded: string): Record<string, unknown>;
