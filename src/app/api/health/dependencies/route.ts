import { timingSafeEqual } from 'node:crypto';

/**
 * Authenticated dependency probe for external monitors only.
 * Unlike /api/health, this checks Supabase REST and Upstash Redis reachability.
 * It returns component status only: never URLs, response bodies, or secrets.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const timeoutMs = 2500;

function authorized(request: Request): boolean {
  const expected = process.env.HEALTHCHECK_TOKEN;
  if (!expected || expected.length < 32) return false;
  const supplied = request.headers.get('authorization') || '';
  const prefix = 'Bearer ';
  if (!supplied.startsWith(prefix)) return false;
  const actualBuffer = Buffer.from(supplied.slice(prefix.length));
  const expectedBuffer = Buffer.from(expected);
  return actualBuffer.length === expectedBuffer.length && timingSafeEqual(actualBuffer, expectedBuffer);
}

async function checkSupabase(): Promise<boolean> {
  const baseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!baseUrl || !anonKey) return false;
  try {
    const url = new URL(baseUrl);
    if (url.protocol !== 'https:' || url.username || url.password) return false;
    const response = await fetch(`${url.origin}/rest/v1/`, {
      method: 'GET',
      headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(timeoutMs),
    });
    return response.ok;
  } catch {
    return false;
  }
}

async function checkRedis(): Promise<boolean> {
  const baseUrl = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!baseUrl || !token) return false;
  try {
    const url = new URL(baseUrl);
    if (url.protocol !== 'https:' || url.username || url.password) return false;
    const response = await fetch(`${url.origin}/`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(['PING']),
      cache: 'no-store',
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) return false;
    const payload = await response.json() as { result?: unknown; error?: unknown };
    return payload.result === 'PONG' && !payload.error;
  } catch {
    return false;
  }
}

export async function GET(request: Request) {
  if (!authorized(request)) {
    return Response.json(
      { status: 'unauthorized' },
      { status: 401, headers: { 'Cache-Control': 'no-store', 'WWW-Authenticate': 'Bearer' } },
    );
  }

  const [supabase, redis] = await Promise.all([checkSupabase(), checkRedis()]);
  const healthy = supabase && redis;
  return Response.json(
    { status: healthy ? 'ok' : 'degraded', service: 'smart-dine-ai', dependencies: { supabase, redis } },
    { status: healthy ? 200 : 503, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } },
  );
}
