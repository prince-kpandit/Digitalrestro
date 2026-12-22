import { NextResponse } from 'next/server';
import { requireMembership } from '@/lib/authz';
export async function GET() {
  try { const {supabase,membership}=await requireMembership(); if(!['owner','manager'].includes(membership.role)) return NextResponse.json({error:'Forbidden'},{status:403});
    const {data,error}=await supabase.from('inventory_suppliers').select('id,name,contact_name,email,phone,address,is_active,created_at').eq('restaurant_id',membership.restaurant_id).eq('is_active',true).order('name');
    if(error) return NextResponse.json({error:'Could not load suppliers'},{status:400}); return NextResponse.json({suppliers:data??[]},{headers:{'Cache-Control':'private, no-store'}});
  } catch(e) { const m=e instanceof Error?e.message:'Request failed'; return NextResponse.json({error:m},{status:m==='UNAUTHENTICATED'?401:400}); }
}
export async function POST(req:Request) {
 try { const {supabase,membership}=await requireMembership(); if(!['owner','manager'].includes(membership.role)) return NextResponse.json({error:'Forbidden'},{status:403});
  if(Number(req.headers.get('content-length')||0)>8192) return NextResponse.json({error:'Request too large'},{status:413}); const b=await req.json().catch(()=>null);
  if(!b||typeof b.name!=='string'||b.name.trim().length<2||b.name.trim().length>120) return NextResponse.json({error:'Invalid supplier name'},{status:400});
  for(const k of ['contactName','email','phone','address']) if(b[k]!=null&&(typeof b[k]!=='string'||b[k].length>300)) return NextResponse.json({error:'Invalid supplier details'},{status:400});
  const {data,error}=await supabase.rpc('create_inventory_supplier',{p_restaurant_id:membership.restaurant_id,p_name:b.name,p_contact_name:b.contactName??null,p_email:b.email??null,p_phone:b.phone??null,p_address:b.address??null});
  if(error) return NextResponse.json({error:'Could not create supplier'},{status:400}); return NextResponse.json({supplier:data},{status:201});
 } catch(e) { const m=e instanceof Error?e.message:'Request failed'; return NextResponse.json({error:m},{status:m==='UNAUTHENTICATED'?401:400}); }
}
