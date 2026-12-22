import { NextRequest } from 'next/server';
import { requireMembership } from '@/lib/authz';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const { supabase, membership } = await requireMembership('manage_offers');
    if (!['owner', 'manager'].includes(membership.role)) return Response.json({ error: 'Forbidden.' }, { status: 403 });
    const { data, error } = await supabase.from('restaurant_offers').select('id,title,description,offer_code,campaign_type,starts_at,ends_at,is_active,discount_type,discount_value,min_order_minor,max_discount_minor,usage_limit,usage_count,created_at').eq('restaurant_id', membership.restaurant_id).order('created_at', { ascending: false });
    if (error) return Response.json({ error: 'Could not load offers.' }, { status: 500 });
    return Response.json({ offers: data ?? [] }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    return Response.json({ error: message === 'UNAUTHENTICATED' ? 'Sign in required.' : 'Could not load offers.' }, { status: message === 'UNAUTHENTICATED' ? 401 : 403 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const { supabase, membership } = await requireMembership('manage_offers');
    if (!['owner', 'manager'].includes(membership.role)) return Response.json({ error: 'Forbidden.' }, { status: 403 });
    const body: unknown = await request.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) return Response.json({ error: 'Invalid offer.' }, { status: 400 });
    const input = body as Record<string, unknown>;
    const title = typeof input.title === 'string' ? input.title.trim() : '';
    const description = typeof input.description === 'string' ? input.description.trim() : '';
    const code = typeof input.code === 'string' ? input.code.trim().toUpperCase() : null;
    const startsAt = typeof input.startsAt === 'string' ? input.startsAt : new Date().toISOString();
    const discountType = input.discountType === 'fixed' ? 'fixed' : 'percent';
    const campaignType = ['happy_hour', 'birthday', 'first_order', 'returning'].includes(String(input.campaignType)) ? String(input.campaignType) : 'standard';
    const discountInput = Number(input.discountValue);
    const discountValue = discountType === 'fixed' ? Math.round(discountInput * 100) : discountInput;
    const minOrderMinor = Number(input.minOrderMinor ?? 0);
    const maxDiscountMinor = input.maxDiscountMinor === null || input.maxDiscountMinor === undefined || input.maxDiscountMinor === '' ? null : Number(input.maxDiscountMinor);
    const usageLimit = input.usageLimit === null || input.usageLimit === undefined || input.usageLimit === '' ? null : Number(input.usageLimit);
    const endsAt = input.endsAt === null || input.endsAt === undefined || input.endsAt === '' ? null : typeof input.endsAt === 'string' ? input.endsAt : 'invalid';
    if (title.length < 3 || title.length > 80 || description.length > 500 || !code || !/^[A-Z0-9_-]{3,24}$/.test(code)
        || !Number.isFinite(discountInput) || (discountType === 'percent' ? !Number.isInteger(discountValue) || discountValue < 1 || discountValue > 100 : discountInput <= 0 || !Number.isSafeInteger(discountValue))
        || !Number.isInteger(minOrderMinor) || minOrderMinor < 0
        || (maxDiscountMinor !== null && (!Number.isInteger(maxDiscountMinor) || maxDiscountMinor < 0))
        || (usageLimit !== null && (!Number.isInteger(usageLimit) || usageLimit < 1))
        || !Number.isFinite(Date.parse(startsAt)) || (endsAt && (!Number.isFinite(Date.parse(endsAt)) || Date.parse(endsAt) <= Date.parse(startsAt)))) {
      return Response.json({ error: 'Check title, description, code and dates.' }, { status: 400 });
    }
    const { data, error } = await supabase.from('restaurant_offers').insert({
      restaurant_id: membership.restaurant_id, title, description, offer_code: code, campaign_type: campaignType,
      starts_at: new Date(startsAt).toISOString(), ends_at: endsAt ? new Date(endsAt).toISOString() : null,
      is_active: true, discount_type: discountType, discount_value: discountValue, min_order_minor: minOrderMinor,
      max_discount_minor: maxDiscountMinor, usage_limit: usageLimit,
    }).select('id,title,description,offer_code,campaign_type,starts_at,ends_at,is_active,discount_type,discount_value,min_order_minor,max_discount_minor,usage_limit,usage_count').single();
    if (error) return Response.json({ error: error.code === '23505' ? 'That offer code is already in use.' : 'Could not create offer.' }, { status: error.code === '23505' ? 409 : 400 });
    return Response.json({ offer: data }, { status: 201, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    return Response.json({ error: message === 'UNAUTHENTICATED' ? 'Sign in required.' : 'Could not create offer.' }, { status: message === 'UNAUTHENTICATED' ? 401 : 403 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const { supabase, membership } = await requireMembership('manage_offers');
    if (!['owner', 'manager'].includes(membership.role)) return Response.json({ error: 'Forbidden.' }, { status: 403 });
    const body: unknown = await request.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) return Response.json({ error: 'Invalid request.' }, { status: 400 });
    const input = body as Record<string, unknown>;
    if (typeof input.id !== 'string' || !/^[0-9a-f-]{36}$/i.test(input.id) || typeof input.isActive !== 'boolean') return Response.json({ error: 'Invalid offer update.' }, { status: 400 });
    const { data, error } = await supabase.from('restaurant_offers').update({ is_active: input.isActive }).eq('id', input.id).eq('restaurant_id', membership.restaurant_id).select('id,is_active').maybeSingle();
    if (error || !data) return Response.json({ error: 'Could not update offer.' }, { status: 400 });
    return Response.json({ offer: data }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    return Response.json({ error: message === 'UNAUTHENTICATED' ? 'Sign in required.' : 'Could not update offer.' }, { status: message === 'UNAUTHENTICATED' ? 401 : 403 });
  }
}
