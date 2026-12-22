import { NextRequest } from 'next/server';
import { requireMembership } from '@/lib/authz';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store, max-age=0'};
export async function GET(){
 try{const {supabase,membership}=await requireMembership();const {data,error}=await supabase.from('staff_attendance').select('id,clock_in_at,clock_out_at,shift_id,note').eq('restaurant_id',membership.restaurant_id).eq('membership_id',(await supabase.from('restaurant_memberships').select('id').eq('restaurant_id',membership.restaurant_id).eq('user_id',(await supabase.auth.getUser()).data.user!.id).eq('is_active',true).single()).data?.id??'').order('clock_in_at',{ascending:false}).limit(30);if(error)return Response.json({error:'Attendance unavailable. Apply migration 0035.'},{status:503,headers});return Response.json({attendance:data??[]},{headers});}
 catch(e){const m=e instanceof Error?e.message:'';return Response.json({error:'Sign in and select a staff workspace.'},{status:m==='UNAUTHENTICATED'?401:403,headers});}
}
export async function POST(request:NextRequest){
 try{const {supabase,user,membership}=await requireMembership();if(!['staff','kitchen','manager'].includes(membership.role))return Response.json({error:'Staff attendance access required.'},{status:403,headers});let b: { action?: unknown; shiftId?: unknown; id?: unknown } | null;try{b=await request.json() as typeof b;}catch{return Response.json({error:'Invalid JSON.'},{status:400,headers});}const {data:me}=await supabase.from('restaurant_memberships').select('id').eq('restaurant_id',membership.restaurant_id).eq('user_id',user.id).eq('is_active',true).single();if(!me)return Response.json({error:'Membership unavailable.'},{status:403,headers});
 if(b?.action==='clock_in'){const shiftId=typeof b.shiftId==='string'?b.shiftId:null;const {data,error}=await supabase.from('staff_attendance').insert({restaurant_id:membership.restaurant_id,membership_id:me.id,shift_id:shiftId}).select('id').single();if(error||!data)return Response.json({error:'Clock-in failed. Check for an existing open shift or valid assigned shift.'},{status:409,headers});return Response.json({ok:true,id:data.id},{status:201,headers});}
 if(b?.action==='clock_out'&&typeof b.id==='string'){const {data,error}=await supabase.from('staff_attendance').update({clock_out_at:new Date().toISOString()}).eq('id',b.id).eq('restaurant_id',membership.restaurant_id).eq('membership_id',me.id).is('clock_out_at',null).select('id').maybeSingle();if(error||!data)return Response.json({error:'Open attendance record not found.'},{status:409,headers});return Response.json({ok:true},{headers});}
 return Response.json({error:'Unsupported attendance action.'},{status:400,headers});
 }catch(e){const m=e instanceof Error?e.message:'';return Response.json({error:'Unable to update attendance.'},{status:m==='UNAUTHENTICATED'?401:403,headers});}
}
