import { NextResponse } from 'next/server';
import { requireMembership } from '@/lib/authz';

export async function GET(req: Request) {
  try {
    const { supabase, membership } = await requireMembership();
    if (!['owner', 'manager'].includes(membership.role)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    const url = new URL(req.url);
    const lookbackDays = Number(url.searchParams.get('lookback') ?? 30);
    const targetCoverDays = Number(url.searchParams.get('cover') ?? 14);
    if (!Number.isInteger(lookbackDays) || lookbackDays < 7 || lookbackDays > 90
        || !Number.isInteger(targetCoverDays) || targetCoverDays < 1 || targetCoverDays > 60) {
      return NextResponse.json({ error: 'Invalid forecast range' }, { status: 400 });
    }
    const { data, error } = await supabase.rpc('get_inventory_forecast', {
      p_restaurant_id: membership.restaurant_id,
      p_lookback_days: lookbackDays,
      p_target_cover_days: targetCoverDays,
    });
    if (error) return NextResponse.json({ error: 'Could not calculate inventory forecast' }, { status: 400 });
    return NextResponse.json({ forecasts: data ?? [], lookbackDays, targetCoverDays }, {
      headers: { 'Cache-Control': 'private, no-store' },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Request failed';
    return NextResponse.json({ error: message }, { status: message === 'UNAUTHENTICATED' ? 401 : 400 });
  }
}
