import { NextResponse } from 'next/server';
import { requireMembership } from '@/lib/authz';
export async function POST(req:Request,{params}:{params:Promise<{id:string}>}) {
 try { const {supabase,membership}=await requireMembership(); if(!['owner','manager'].includes(membership.role)) return NextResponse.json({error:'Forbidden'},{status:403});
  if(Number(req.headers.get('content-length')||0)>16384) return NextResponse.json({error:'Request too large'},{status:413}); const b=await req.json().catch(()=>null); const {id}=await params;
  if(!/^[0-9a-f-]{36}$/i.test(id)||!b||!Array.isArray(b.receipts)||b.receipts.length<1||b.receipts.length>100||b.receipts.some((r: { lineId?: unknown; quantity?: unknown })=>!r||typeof r.lineId!=='string'||typeof r.quantity!=='number'||!Number.isFinite(r.quantity)||r.quantity<=0||r.quantity>100000000)) return NextResponse.json({error:'Invalid receipt details'},{status:400});
  const {data,error}=await supabase.rpc('receive_inventory_purchase_order',{p_restaurant_id:membership.restaurant_id,p_purchase_order_id:id,p_receipts:b.receipts});
  if(error) return NextResponse.json({error:'Could not receive purchase order; check remaining quantities and status'},{status:400}); return NextResponse.json({receipt:data});
 } catch(e) { const m=e instanceof Error?e.message:'Request failed'; return NextResponse.json({error:m},{status:m==='UNAUTHENTICATED'?401:400}); }
}
