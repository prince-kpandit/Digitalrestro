import { NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
export const dynamic = 'force-dynamic';
export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return Response.json({ error: 'Sign in required.' }, { status: 401 });
  const restaurantId = request.nextUrl.searchParams.get('restaurantId');
  if (!restaurantId || !/^[0-9a-f-]{36}$/i.test(restaurantId)) return Response.json({ error: 'Restaurant is required.' }, { status: 400 });
  const [{ data: rewards, error: rewardError }, { data: ledger, error: ledgerError }, { data: tiers, error: tierError }, { data: earnedRows, error: earnedError }] = await Promise.all([
    supabase.from('loyalty_rewards').select('id,title,description,points_cost').eq('restaurant_id', restaurantId).eq('is_active', true).order('points_cost'),
    supabase.from('loyalty_transactions').select('points,entry_type,description,created_at').eq('restaurant_id', restaurantId).eq('customer_id', user.id).order('created_at', { ascending: false }).limit(100),
    supabase.from('loyalty_membership_tiers').select('id,name,description,min_lifetime_points,sort_order').eq('restaurant_id', restaurantId).eq('is_active', true).order('min_lifetime_points', { ascending: false }),
    supabase.from('loyalty_transactions').select('points').eq('restaurant_id', restaurantId).eq('customer_id', user.id).eq('entry_type', 'earned').gt('points', 0),
  ]);
  if (rewardError || ledgerError || tierError || earnedError) return Response.json({ error: 'Rewards unavailable.' }, { status: 503 });
  const pointsBalance = (ledger ?? []).reduce((sum, row) => sum + row.points, 0);
  const lifetimeEarnedPoints = (earnedRows ?? []).reduce((sum, row) => sum + row.points, 0);
  const membershipTier = (tiers ?? []).find((tier) => lifetimeEarnedPoints >= tier.min_lifetime_points) ?? null;
  return Response.json({ rewards, transactions: ledger, pointsBalance, lifetimeEarnedPoints, membershipTier, nextTier: (tiers ?? []).filter((tier) => tier.min_lifetime_points > lifetimeEarnedPoints).sort((a,b) => a.min_lifetime_points-b.min_lifetime_points)[0] ?? null }, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } });
}
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return Response.json({ error: 'Sign in required.' }, { status: 401 });
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body || typeof body.rewardId !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.rewardId)) return Response.json({ error: 'Invalid reward.' }, { status: 400 });
  const { data, error } = await supabase.rpc('customer_redeem_loyalty_reward', { p_reward_id: body.rewardId });
  if (error) return Response.json({ error: /insufficient/i.test(error.message) ? 'Not enough points for this reward.' : 'Reward could not be redeemed.' }, { status: 409 });
  return Response.json(data, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } });
}
