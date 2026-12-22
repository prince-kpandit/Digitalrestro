import { NextRequest, NextResponse } from 'next/server';
import { requireMembership } from '@/lib/authz';

export const dynamic = 'force-dynamic';
export async function GET(request: NextRequest) {
  try {
    const { supabase, membership } = await requireMembership();
    if (!['owner', 'manager'].includes(membership.role)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403, headers: { 'Cache-Control': 'no-store' } });
    }
    const requested = Number(request.nextUrl.searchParams.get('days') ?? 30);
    const days = [7, 30, 90].includes(requested) ? requested : 30;
    const { data, error } = await supabase.rpc('get_financial_reconciliation', {
      p_restaurant_id: membership.restaurant_id, p_days: days,
    });
    if (error) {
      const forbidden = /forbidden/i.test(error.message);
      return NextResponse.json({ error: forbidden ? 'Forbidden' : 'Financial report temporarily unavailable. Apply database migration 0034.' }, {
        status: forbidden ? 403 : 503, headers: { 'Cache-Control': 'no-store' },
      });
    }
    return NextResponse.json(data, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Request failed';
    const status = message === 'UNAUTHENTICATED' ? 401 : message === 'FORBIDDEN' ? 403 : 400;
    return NextResponse.json({ error: status === 401 ? 'Sign in required' : status === 403 ? 'Forbidden' : 'Select a single active restaurant membership' }, { status, headers: { 'Cache-Control': 'no-store' } });
  }
}
