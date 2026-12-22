import { NextResponse } from 'next/server';
import { requireMembership } from '@/lib/authz';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export async function GET(_req: Request, {params}:{params:Promise<{id:string}>}) {
  try { const {supabase,membership}=await requireMembership(); if(!['owner','manager','staff'].includes(membership.role)) return NextResponse.json({error:'Forbidden'},{status:403}); const {id}=await params; if(!UUID.test(id)) return NextResponse.json({error:'Invalid invoice ID'},{status:400}); const {data,error}=await supabase.from('billing_invoices').select('id,invoice_number,snapshot,issued_at').eq('id',id).eq('restaurant_id',membership.restaurant_id).single(); if(error||!data) return NextResponse.json({error:'Invoice not found'},{status:404}); return NextResponse.json(data,{headers:{'Cache-Control':'private, no-store'}}); }
  catch(e) { const m=e instanceof Error?e.message:''; const s=m==='UNAUTHENTICATED'?401:m==='FORBIDDEN'?403:400; return NextResponse.json({error:'Unable to load invoice.'},{status:s}); }
}
