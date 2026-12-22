import { createClient } from '@/lib/supabase/server';

/**
 * Always call from a server action/route handler before tenant data access.
 * RLS is the second enforcement layer; never trust tenant_id supplied by browser.
 */
export async function requireMembership(permission?: string){
 const supabase=await createClient();
 const {data:{user},error}=await supabase.auth.getUser();
 if(error || !user) throw new Error('UNAUTHENTICATED');
 const {data: memberships,error:membershipError}=await supabase
  .from('restaurant_memberships').select('restaurant_id, role, is_active, permissions')
  .eq('user_id',user.id).eq('is_active',true);
 if(membershipError || !memberships?.length) throw new Error('NO_ACTIVE_MEMBERSHIP');
 if(memberships.length!==1) throw new Error('SELECT_RESTAURANT_CONTEXT_REQUIRED');
 const membership=memberships[0] as {restaurant_id:string;role:string;is_active:boolean;permissions:Record<string,boolean>};
 if(permission && membership.role!=='owner' && membership.role!=='manager' && membership.permissions?.[permission]!==true) throw new Error('FORBIDDEN');
 return {supabase,user,membership};
}
