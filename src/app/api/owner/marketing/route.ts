import { NextResponse } from 'next/server';
import { requireMembership } from '@/lib/authz';
export const dynamic = 'force-dynamic';
const noStore = { 'Cache-Control': 'private, no-store, max-age=0' };
export async function GET() {
  try {
    const { supabase, membership } = await requireMembership();
    if (!['owner', 'manager'].includes(membership.role)) return NextResponse.json({ error: 'Manager access required.' }, { status: 403 });
    const [{ data: counts, error: countError }, { data: campaigns, error: campaignError }] = await Promise.all([
      supabase.rpc('get_customer_segment_counts', { p_restaurant_id: membership.restaurant_id }),
      supabase.from('marketing_campaign_drafts').select('id,name,segment,email_subject,status,created_at').eq('restaurant_id', membership.restaurant_id).order('created_at', { ascending: false }).limit(50),
    ]);
    if (countError || campaignError) return NextResponse.json({ error: 'Marketing data is not available. Apply migration 0039 first.' }, { status: 503 });
    return NextResponse.json({ segments: counts ?? [], campaigns: campaigns ?? [] }, { headers: noStore });
  } catch (error) { const message = error instanceof Error ? error.message : ''; return NextResponse.json({ error: 'Unable to load marketing data.' }, { status: message === 'UNAUTHENTICATED' ? 401 : 403 }); }
}
export async function POST(request: Request) {
  try {
    const { supabase, membership, user } = await requireMembership();
    if (!['owner', 'manager'].includes(membership.role)) return NextResponse.json({ error: 'Manager access required.' }, { status: 403 });
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    const segments = ['all_opted_in', 'new_customers', 'repeat_customers', 'lapsed_customers', 'birthday_month'];
    if (!body || typeof body.name !== 'string' || body.name.trim().length < 2 || body.name.trim().length > 100 || typeof body.emailSubject !== 'string' || body.emailSubject.trim().length < 2 || body.emailSubject.trim().length > 160 || typeof body.emailBody !== 'string' || body.emailBody.trim().length < 2 || body.emailBody.length > 10000 || typeof body.segment !== 'string' || !segments.includes(body.segment)) return NextResponse.json({ error: 'Invalid campaign draft.' }, { status: 400 });
    const { data, error } = await supabase.from('marketing_campaign_drafts').insert({ restaurant_id: membership.restaurant_id, name: body.name.trim(), segment: body.segment, email_subject: body.emailSubject.trim(), email_body: body.emailBody.trim(), created_by: user.id }).select('id,name,segment,email_subject,status,created_at').single();
    if (error || !data) return NextResponse.json({ error: 'Could not save campaign draft.' }, { status: 503 });
    return NextResponse.json({ campaign: data }, { status: 201, headers: noStore });
  } catch (error) { const message = error instanceof Error ? error.message : ''; return NextResponse.json({ error: 'Unable to save campaign draft.' }, { status: message === 'UNAUTHENTICATED' ? 401 : 403 }); }
}
