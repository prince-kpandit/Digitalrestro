import { createClient } from '@/lib/supabase/server';
import StaffManagement from './ui';
export const dynamic='force-dynamic';
export default async function StaffManagementPage(){const s=await createClient();const {data:{user}}=await s.auth.getUser();if(!user)return <main className="p-6">Please sign in.</main>;const {data:m}=await s.from('restaurant_memberships').select('role,is_active').eq('user_id',user.id).eq('is_active',true);if(!m||m.length!==1||!['owner','manager'].includes(m[0].role))return <main className="p-6">Owner or manager access required.</main>;return <StaffManagement/>;}
