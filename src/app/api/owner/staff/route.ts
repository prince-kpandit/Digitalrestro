import { NextRequest } from 'next/server';
import { requireMembership } from '@/lib/authz';
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store, max-age=0' };
export async function GET() {
  try {
    const { supabase, membership } = await requireMembership();
    if (!['owner','manager'].includes(membership.role)) return Response.json({ error: 'Manager access required.' }, { status: 403, headers });
    const [{ data: members, error: me }, { data: shifts, error: se }, { data: attendance, error: ae }] = await Promise.all([
      supabase.from('restaurant_memberships').select('id,user_id,role,is_active,created_at').eq('restaurant_id', membership.restaurant_id).order('created_at'),
      supabase.from('staff_shifts').select('id,membership_id,starts_at,ends_at,role_label,notes').eq('restaurant_id', membership.restaurant_id).gte('ends_at', new Date(Date.now()-86400000).toISOString()).order('starts_at').limit(100),
      supabase.from('staff_attendance').select('id,membership_id,shift_id,clock_in_at,clock_out_at,note').eq('restaurant_id', membership.restaurant_id).gte('clock_in_at', new Date(Date.now()-7*86400000).toISOString()).order('clock_in_at', { ascending: false }).limit(200)
    ]);
    if (me || se || ae) return Response.json({ error: 'Staff management data unavailable. Apply migration 0035.' }, { status: 503, headers });
    return Response.json({ members: members ?? [], shifts: shifts ?? [], attendance: attendance ?? [] }, { headers });
  } catch (e) { const m=e instanceof Error?e.message:''; return Response.json({ error: 'Unable to load staff management.' }, { status: m==='UNAUTHENTICATED'?401:403, headers }); }
}
export async function POST(request: NextRequest) {
  try {
    const { supabase, user, membership } = await requireMembership();
    if (!['owner','manager'].includes(membership.role)) return Response.json({ error: 'Manager access required.' }, { status: 403, headers });
    const raw=await request.text(); if(Buffer.byteLength(raw,'utf8')>5000) return Response.json({error:'Request too large.'},{status:413,headers});
    let b: { action?: unknown; membershipId?: unknown; startsAt?: unknown; endsAt?: unknown; roleLabel?: unknown; notes?: unknown } | null; try { b=JSON.parse(raw) as typeof b; } catch { return Response.json({error:'Invalid JSON.'},{status:400,headers}); }
    if (!b || b.action!=='create_shift' || typeof b.membershipId!=='string' || typeof b.startsAt!=='string' || typeof b.endsAt!=='string') return Response.json({error:'Invalid shift details.'},{status:400,headers});
    const start=Date.parse(b.startsAt), end=Date.parse(b.endsAt); if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start||end-start>18*3600000||start<Date.now()-86400000) return Response.json({error:'Shift must be valid, future/current and no longer than 18 hours.'},{status:400,headers});
    const { data: target, error: targetError }=await supabase.from('restaurant_memberships').select('id').eq('id',b.membershipId).eq('restaurant_id',membership.restaurant_id).eq('is_active',true).in('role',['staff','kitchen','manager']).maybeSingle();
    if(targetError||!target) return Response.json({error:'Active staff member not found.'},{status:400,headers});
    const roleLabel=typeof b.roleLabel==='string'?b.roleLabel.trim():'General'; const notes=typeof b.notes==='string'?b.notes.trim():'';
    if(!roleLabel||roleLabel.length>60||notes.length>500) return Response.json({error:'Invalid role label or notes.'},{status:400,headers});
    const {data,error}=await supabase.from('staff_shifts').insert({restaurant_id:membership.restaurant_id,membership_id:target.id,starts_at:new Date(start).toISOString(),ends_at:new Date(end).toISOString(),role_label:roleLabel,notes:notes||null,created_by:user.id}).select('id').single();
    if(error||!data) return Response.json({error:'Could not create shift.'},{status:503,headers});
    return Response.json({ok:true,id:data.id},{status:201,headers});
  } catch(e) { const m=e instanceof Error?e.message:''; return Response.json({error:'Unable to create shift.'},{status:m==='UNAUTHENTICATED'?401:403,headers}); }
}
