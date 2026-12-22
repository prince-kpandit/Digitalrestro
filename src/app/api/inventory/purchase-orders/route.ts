import { NextResponse } from 'next/server';
import { requireMembership } from '@/lib/authz';
export async function GET() {
 try { const {supabase,membership}=await requireMembership(); if(!['owner','manager'].includes(membership.role)) return NextResponse.json({error:'Forbidden'},{status:403});
  const {data,error}=await supabase.from('inventory_purchase_orders').select('id,order_number,status,notes,created_at,supplier_id').eq('restaurant_id',membership.restaurant_id).order('created_at',{ascending:false}).limit(100);
  if(error) return NextResponse.json({error:'Could not load purchase orders'},{status:400}); const ids=(data??[]).map(x=>x.id);
  const {data:lines}=ids.length?await supabase.from('inventory_purchase_order_lines').select('id,purchase_order_id,item_id,quantity_ordered,quantity_received,unit_cost_paisa').eq('restaurant_id',membership.restaurant_id).in('purchase_order_id',ids):{data:[]};
  return NextResponse.json({purchaseOrders:(data??[]).map(po=>({...po,lines:(lines??[]).filter(l=>l.purchase_order_id===po.id)}))},{headers:{'Cache-Control':'private, no-store'}});
 } catch(e) { const m=e instanceof Error?e.message:'Request failed'; return NextResponse.json({error:m},{status:m==='UNAUTHENTICATED'?401:400}); }
}
export async function POST(req:Request) {
 try { const {supabase,membership}=await requireMembership(); if(!['owner','manager'].includes(membership.role)) return NextResponse.json({error:'Forbidden'},{status:403});
  if(Number(req.headers.get('content-length')||0)>32768) return NextResponse.json({error:'Request too large'},{status:413}); const b=await req.json().catch(()=>null);
  if(!b||typeof b.supplierId!=='string'||!Array.isArray(b.lines)||b.lines.length<1||b.lines.length>100||b.lines.some((l: { itemId?: unknown; quantity?: unknown; unitCostPaisa?: unknown })=>!l||typeof l.itemId!=='string'||typeof l.quantity!=='number'||!Number.isFinite(l.quantity)||l.quantity<=0||l.quantity>100000000||typeof l.unitCostPaisa!=='number'||!Number.isSafeInteger(l.unitCostPaisa)||l.unitCostPaisa<0)) return NextResponse.json({error:'Invalid purchase order'},{status:400});
  const {data,error}=await supabase.rpc('create_inventory_purchase_order',{p_restaurant_id:membership.restaurant_id,p_supplier_id:b.supplierId,p_lines:b.lines,p_notes:typeof b.notes==='string'?b.notes.slice(0,1000):null});
  if(error) return NextResponse.json({error:'Could not create purchase order'},{status:400}); return NextResponse.json({purchaseOrder:data},{status:201});
 } catch(e) { const m=e instanceof Error?e.message:'Request failed'; return NextResponse.json({error:m},{status:m==='UNAUTHENTICATED'?401:400}); }
}
