import { NextRequest } from 'next/server';
import QRCode from 'qrcode';
import { requireMembership } from '@/lib/authz';

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  try {
    const { supabase, membership } = await requireMembership();
    if (!['owner', 'manager'].includes(membership.role)) {
      return Response.json({ error: 'Only an owner or manager can rotate a table QR.' }, { status: 403 });
    }
    const raw = await request.text();
    if (Buffer.byteLength(raw, 'utf8') > 2048) return Response.json({ error: 'Request too large.' }, { status: 413 });
    let body: unknown;
    try { body = JSON.parse(raw); } catch { return Response.json({ error: 'Invalid JSON.' }, { status: 400 }); }
    if (!body || typeof body !== 'object' || Array.isArray(body)
      || typeof (body as Record<string, unknown>).tableId !== 'string'
      || !/^[0-9a-f-]{36}$/i.test((body as Record<string, string>).tableId)) {
      return Response.json({ error: 'A valid tableId is required.' }, { status: 400 });
    }
    const { data, error } = await supabase.rpc('rotate_table_qr_token', {
      p_restaurant_id: membership.restaurant_id,
      p_table_id: (body as Record<string, string>).tableId,
    });
    if (error || !data) return Response.json({ error: 'Could not rotate table QR.' }, { status: 400 });
    const baseUrl = process.env.APP_BASE_URL;
    if (!baseUrl) return Response.json({ error: 'APP_BASE_URL is not configured.' }, { status: 500 });
    const { data: table, error: tableError } = await supabase.from('restaurant_tables')
      .select('table_code,display_name').eq('id', (body as Record<string, string>).tableId)
      .eq('restaurant_id', membership.restaurant_id).single();
    if (tableError || !table) return Response.json({ error: 'Table not found.' }, { status: 404 });
    const { data: restaurant } = await supabase.from('restaurants').select('slug')
      .eq('id', membership.restaurant_id).single();
    if (!restaurant?.slug) return Response.json({ error: 'Restaurant not found.' }, { status: 404 });
    const qrUrl = new URL(`/r/${restaurant.slug}`, baseUrl);
    qrUrl.searchParams.set('token', data as string);
    const qrDataUrl = await QRCode.toDataURL(qrUrl.toString(), { errorCorrectionLevel: 'H', margin: 2, width: 640 });
    return Response.json({ qrUrl: qrUrl.toString(), qrDataUrl, table: table.display_name, tokenRotated: true }, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Request failed';
    const status = message === 'UNAUTHENTICATED' ? 401 : message === 'FORBIDDEN' ? 403 : 400;
    return Response.json({ error: message }, { status });
  }
}
