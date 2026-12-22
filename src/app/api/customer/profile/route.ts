import { NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
export const dynamic = 'force-dynamic';
export async function GET() {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return Response.json({ error: 'Sign in required.' }, { status: 401 });
  const { data, error } = await supabase.from('customer_profiles').select('user_id,display_name,phone,birthday,marketing_opt_in,order_email_notifications,created_at').eq('user_id', user.id).maybeSingle();
  if (error) return Response.json({ error: 'Profile unavailable.' }, { status: 503 });
  return Response.json({ profile: data }, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } });
}
export async function PATCH(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return Response.json({ error: 'Sign in required.' }, { status: 401 });
  let body: unknown; try { body = await request.json(); } catch { return Response.json({ error: 'Invalid JSON.' }, { status: 400 }); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return Response.json({ error: 'Invalid profile.' }, { status: 400 });
  const input = body as Record<string, unknown>;
  if (Object.keys(input).some(k => !['displayName','phone','birthday','marketingOptIn','orderEmailNotifications'].includes(k))) return Response.json({ error: 'Unsupported profile field.' }, { status: 400 });
  const { data: existing } = await supabase.from('customer_profiles').select('display_name,phone,birthday,marketing_opt_in,order_email_notifications').eq('user_id', user.id).maybeSingle();
  const displayName = typeof input.displayName === 'string' ? input.displayName.trim() : (existing?.display_name ?? '');
  const phone = typeof input.phone === 'string' ? input.phone.trim() : (existing?.phone ?? '');
  const birthday = input.birthday === undefined ? (existing?.birthday ?? null) : input.birthday === null || input.birthday === '' ? null : typeof input.birthday === 'string' ? input.birthday : 'invalid';
  const marketingOptIn = input.marketingOptIn === undefined ? (existing?.marketing_opt_in ?? false) : input.marketingOptIn === true;
  const orderEmailNotifications = input.orderEmailNotifications === undefined ? (existing?.order_email_notifications ?? false) : input.orderEmailNotifications === true;
  const birthdayIsValid = birthday === null || (typeof birthday === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(birthday) && Number.isFinite(Date.parse(birthday)) && birthday <= new Date().toISOString().slice(0,10));
  if (displayName.length > 80 || phone.length > 24 || (phone && !/^\+?[0-9 ()-]{7,24}$/.test(phone)) || !birthdayIsValid || (input.marketingOptIn !== undefined && typeof input.marketingOptIn !== 'boolean') || (input.orderEmailNotifications !== undefined && typeof input.orderEmailNotifications !== 'boolean')) return Response.json({ error: 'Check your profile details and birthday.' }, { status: 400 });
  const { data, error } = await supabase.from('customer_profiles').upsert({ user_id: user.id, display_name: displayName, phone, birthday, marketing_opt_in: marketingOptIn, order_email_notifications: orderEmailNotifications, updated_at: new Date().toISOString() }).select('user_id,display_name,phone,birthday,marketing_opt_in,order_email_notifications').single();
  if (error) return Response.json({ error: 'Profile could not be saved.' }, { status: 503 });
  return Response.json({ profile: data }, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } });
}
