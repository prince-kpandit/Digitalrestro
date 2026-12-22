/** Lightweight liveness endpoint for load balancers and uptime monitors.
 * Deliberately does not query Supabase or disclose environment/configuration details.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function GET() {
  return Response.json(
    { status: 'ok', service: 'smart-dine-ai' },
    {
      status: 200,
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate',
        'X-Content-Type-Options': 'nosniff',
      },
    },
  );
}
