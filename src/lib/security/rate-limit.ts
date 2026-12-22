import { createHash } from 'node:crypto';
import { NextRequest } from 'next/server';

type LimitResult = { success: boolean; remaining: number; reset: number; unavailable?: boolean };

/** Shared fixed-window limiter backed by Upstash Redis REST. Fails closed in production. */
export async function rateLimit(request: NextRequest, bucket: string, limit: number, windowSeconds: number): Promise<LimitResult> {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) {
    if (process.env.NODE_ENV === 'production') return { success: false, remaining: 0, reset: Date.now() + 60_000, unavailable: true };
    return { success: true, remaining: limit, reset: Date.now() + windowSeconds * 1000 };
  }

  // Only trust a header that the hosting reverse proxy overwrites. Configure
  // RATE_LIMIT_IP_HEADER to the provider's canonical client-IP header if needed.
  const configuredHeader = (process.env.RATE_LIMIT_IP_HEADER || 'x-real-ip').toLowerCase();
  const allowedHeaders = new Set(['x-real-ip', 'cf-connecting-ip', 'x-forwarded-for']);
  if (!allowedHeaders.has(configuredHeader)) {
    return { success: false, remaining: 0, reset: Date.now() + 30_000, unavailable: true };
  }
  const rawIp = request.headers.get(configuredHeader) || '';
  const ip = configuredHeader === 'x-forwarded-for' ? rawIp.split(',')[0].trim() : rawIp.trim();
  if (!ip) {
    if (process.env.NODE_ENV === 'production')
      return { success: false, remaining: 0, reset: Date.now() + 30_000, unavailable: true };
  }
  const ipHash = createHash('sha256').update(ip || 'local-development').digest('hex').slice(0, 24);
  const key = `sda:rl:${bucket}:${ipHash}:${Math.floor(Date.now() / (windowSeconds * 1000))}`;

  try {
    const redisUrl = new URL(url);
    if (redisUrl.protocol !== 'https:' || redisUrl.username || redisUrl.password) throw new Error('Invalid Redis REST URL');
    // A single Lua command makes INCR + first-hit expiry atomic. A pipelined
    // pair can leave a permanent key if the second command fails independently.
    const atomicIncrement = "local n = redis.call('INCR', KEYS[1]); if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]); end; return n";
    const response = await fetch(`${redisUrl.toString().replace(/\/$/, '')}/`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(['EVAL', atomicIncrement, '1', key, String(windowSeconds + 5)]),
      cache: 'no-store',
      signal: AbortSignal.timeout(2500),
    });
    if (!response.ok) throw new Error('Rate limiter unavailable');
    const result = await response.json() as { result?: number; error?: string };
    if (result.error) throw new Error('Rate limiter command failed');
    const count = Number(result.result);
    if (!Number.isFinite(count)) throw new Error('Invalid rate limiter response');
    const reset = (Math.floor(Date.now() / (windowSeconds * 1000)) + 1) * windowSeconds * 1000;
    return { success: count <= limit, remaining: Math.max(0, limit - count), reset };
  } catch {
    // Fail closed: public order endpoints should not become unmetered during Redis outages.
    return { success: false, remaining: 0, reset: Date.now() + 30_000, unavailable: true };
  }
}

export function rateLimitUnavailableResponse() {
  return Response.json({ error: 'Request protection is temporarily unavailable. Please try again shortly.' }, {
    status: 503,
    headers: { 'Retry-After': '30', 'Cache-Control': 'no-store' },
  });
}

export function rateLimitResponse(reset: number) {
  const retryAfter = Math.max(1, Math.ceil((reset - Date.now()) / 1000));
  return Response.json({ error: 'Too many requests. Please try again shortly.' }, {
    status: 429,
    headers: { 'Retry-After': String(retryAfter), 'Cache-Control': 'no-store' },
  });
}
