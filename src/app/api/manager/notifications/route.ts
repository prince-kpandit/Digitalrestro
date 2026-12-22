import { requireMembership } from '@/lib/authz';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store, max-age=0' };
const emailOk = (v: string) => v.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

export async function GET() {
  try {
    const { supabase, membership } = await requireMembership();
    if (!['owner','manager'].includes(membership.role)) return Response.json({ error: 'Forbidden' }, { status: 403, headers });
    const { data, error } = await supabase.from('restaurant_notification_settings').select('*').eq('restaurant_id', membership.restaurant_id).maybeSingle();
    if (error) return Response.json({ error: 'Notification settings unavailable. Apply migration 0009.' }, { status: 503, headers });
    return Response.json({ settings: data }, { headers });
  } catch (e) {
    const m = e instanceof Error ? e.message : '';
    return Response.json({ error: m === 'UNAUTHENTICATED' ? 'Sign in required' : 'Select one active restaurant membership' }, { status: m === 'UNAUTHENTICATED' ? 401 : 400, headers });
  }
}

export async function PUT(request: Request) {
  try {
    const { supabase, membership } = await requireMembership();
    if (!['owner','manager'].includes(membership.role)) return Response.json({ error: 'Forbidden' }, { status: 403, headers });
    const body = await request.json();
    const emails = Array.isArray(body.email_recipients) ? body.email_recipients : [];
    if (emails.length > 10 || !emails.every((x: unknown) => typeof x === 'string' && emailOk(x))) return Response.json({ error: 'Invalid email recipients' }, { status: 400, headers });
    const row = {
      restaurant_id: membership.restaurant_id, email_recipients: emails, email_enabled: body.email_enabled === true,
      daily_report_enabled: body.daily_report_enabled === true, updated_at: new Date().toISOString(),
    };
    const { data, error } = await supabase.from('restaurant_notification_settings').upsert(row, { onConflict: 'restaurant_id' }).select('*').single();
    if (error) return Response.json({ error: 'Could not save notification settings' }, { status: 503, headers });
    return Response.json({ settings: data }, { headers });
  } catch (e) {
    const m = e instanceof Error ? e.message : '';
    return Response.json({ error: m === 'UNAUTHENTICATED' ? 'Sign in required' : 'Invalid request or restaurant context' }, { status: m === 'UNAUTHENTICATED' ? 401 : 400, headers });
  }
}
