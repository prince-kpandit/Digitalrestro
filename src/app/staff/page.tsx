import { createClient } from '@/lib/supabase/server';
import StaffBoard from './ui';
export default async function StaffPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return <main className="p-6">Please sign in.</main>;
  const { data: memberships } = await supabase.from('restaurant_memberships')
    .select('restaurant_id,role').eq('user_id', user.id).eq('is_active', true);
  if (!memberships?.length) return <main className="p-6">Staff access denied.</main>;
  if (memberships.length !== 1) return <main className="p-6">Select a restaurant workspace first.</main>;
  const member = memberships[0];
  if (!['owner', 'manager', 'staff', 'kitchen'].includes(member.role)) return <main className="p-6">Staff access denied.</main>;
  const { data } = await supabase.from('service_requests')
    .select('id,table_id,request_type,note,status,created_at,restaurant_tables:table_id(display_name,table_code)')
    .eq('restaurant_id', member.restaurant_id).in('status', ['open', 'claimed']).order('created_at');
  return <StaffBoard initialRequests={data ?? []} />;
}
