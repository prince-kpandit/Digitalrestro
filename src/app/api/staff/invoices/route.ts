import { NextResponse } from 'next/server';
import { requireMembership } from '@/lib/authz';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export async function POST(req: Request) {
  try {
    const { supabase, membership } = await requireMembership();
    if (!['owner','manager','staff'].includes(membership.role)) return NextResponse.json({error:'Forbidden'}, {status:403});
    const body = await req.json().catch(() => null);
    if (!body || typeof body.orderId !== 'string' || !UUID.test(body.orderId)) return NextResponse.json({error:'Invalid order ID'}, {status:400});
    const {data,error} = await supabase.rpc('issue_paid_order_invoice',{p_restaurant_id:membership.restaurant_id,p_order_id:body.orderId});
    if (error) return NextResponse.json({error:'Invoice can only be issued for a paid order.'},{status:409});
    return NextResponse.json(data);
  } catch (e) { const m=e instanceof Error?e.message:''; const s=m==='UNAUTHENTICATED'?401:m==='FORBIDDEN'?403:400; return NextResponse.json({error:'Unable to issue invoice.'},{status:s}); }
}
