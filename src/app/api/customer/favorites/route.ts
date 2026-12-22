import { NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
export const dynamic = 'force-dynamic';
async function getUserClient() { const supabase = await createClient(); const { data: { user }, error } = await supabase.auth.getUser(); return { supabase, user: error ? null : user }; }
export async function GET() {
  const { supabase, user } = await getUserClient(); if (!user) return Response.json({ error: 'Sign in required.' }, { status: 401 });
  const { data, error } = await supabase.from('customer_favorites').select('restaurant_id,menu_item_id,created_at,menu_items(name,description,price_minor,currency,image_url,is_available)').eq('customer_id', user.id).order('created_at', { ascending: false }).limit(100);
  if (error) return Response.json({ error: 'Favorites unavailable.' }, { status: 503 });
  return Response.json({ favorites: data }, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } });
}
export async function POST(request: NextRequest) {
  const { supabase, user } = await getUserClient(); if (!user) return Response.json({ error: 'Sign in required.' }, { status: 401 });
  let body: unknown; try { body = await request.json(); } catch { return Response.json({ error: 'Invalid JSON.' }, { status: 400 }); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return Response.json({ error: 'Invalid favorite.' }, { status: 400 });
  const input = body as Record<string, unknown>;
  if (typeof input.restaurantId !== 'string' || !/^[0-9a-f-]{36}$/i.test(input.restaurantId) || typeof input.menuItemId !== 'string' || !/^[0-9a-f-]{36}$/i.test(input.menuItemId)) return Response.json({ error: 'Invalid favorite.' }, { status: 400 });
  const { error: profileError } = await supabase.from('customer_profiles').upsert({ user_id: user.id }, { onConflict: 'user_id', ignoreDuplicates: true });
  if (profileError) return Response.json({ error: 'Customer profile unavailable.' }, { status: 503 });
  const { error } = await supabase.from('customer_favorites').upsert({ customer_id: user.id, restaurant_id: input.restaurantId, menu_item_id: input.menuItemId }, { onConflict: 'customer_id,restaurant_id,menu_item_id', ignoreDuplicates: true });
  if (error) return Response.json({ error: 'Could not save favorite.' }, { status: 400 });
  return Response.json({ success: true });
}
export async function DELETE(request: NextRequest) {
  const { supabase, user } = await getUserClient(); if (!user) return Response.json({ error: 'Sign in required.' }, { status: 401 });
  const input = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!input || typeof input.restaurantId !== 'string' || typeof input.menuItemId !== 'string') return Response.json({ error: 'Invalid favorite.' }, { status: 400 });
  const { error } = await supabase.from('customer_favorites').delete().eq('customer_id', user.id).eq('restaurant_id', input.restaurantId).eq('menu_item_id', input.menuItemId);
  if (error) return Response.json({ error: 'Could not remove favorite.' }, { status: 400 });
  return Response.json({ success: true });
}
