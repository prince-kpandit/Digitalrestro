import { NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
export const dynamic = 'force-dynamic';
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return Response.json({ error: 'Sign in required.' }, { status: 401 });
  let body: unknown; try { body = await request.json(); } catch { return Response.json({ error: 'Invalid JSON.' }, { status: 400 }); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return Response.json({ error: 'Invalid claim.' }, { status: 400 });
  const input = body as Record<string, unknown>;
  if (typeof input.slug !== 'string' || !/^[a-z0-9-]{1,80}$/i.test(input.slug) || typeof input.token !== 'string' || !/^[a-f0-9]{48}$/i.test(input.token) || typeof input.orderId !== 'string' || !/^[0-9a-f-]{36}$/i.test(input.orderId)) return Response.json({ error: 'Check the QR and order details.' }, { status: 400 });
  const { data, error } = await supabase.rpc('customer_claim_order', { p_slug: input.slug, p_qr_token: input.token, p_order_id: input.orderId });
  if (error) return Response.json({ error: 'This order cannot be linked to your account.' }, { status: 403 });
  return Response.json(data, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } });
}
