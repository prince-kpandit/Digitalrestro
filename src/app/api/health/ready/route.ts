/**
 * Deployment readiness probe. This checks only required configuration presence;
 * it deliberately does not expose variable names or secret values and does not
 * pretend to prove that external providers/database are reachable.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const requiredServerConfig = [
  'NEXT_PUBLIC_SUPABASE_URL',
  'NEXT_PUBLIC_SUPABASE_ANON_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
  'UPSTASH_REDIS_REST_URL',
  'UPSTASH_REDIS_REST_TOKEN',
  'RESEND_API_KEY',
  'NOTIFICATION_FROM_EMAIL',
] as const;

export function GET() {
  const configured = requiredServerConfig.every((key) => {
    const value = process.env[key];
    return typeof value === 'string' && value.trim().length > 0;
  }) && (process.env.CRON_SECRET?.length ?? 0) >= 32;

  return Response.json(
    { status: configured ? 'ready' : 'not_ready', service: 'smart-dine-ai' },
    {
      status: configured ? 200 : 503,
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate',
        'X-Content-Type-Options': 'nosniff',
      },
    },
  );
}
