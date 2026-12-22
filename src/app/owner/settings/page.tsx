import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import SettingsClient from './ui';
export const dynamic = 'force-dynamic';
export default async function OwnerSettingsPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return <main className="p-8">Please sign in.</main>;
  const { data } = await supabase.from('restaurant_memberships').select('role,is_active').eq('user_id', user.id).eq('is_active', true);
  if (!data || data.length !== 1 || data[0].role !== 'owner') return <main className="p-8">Owner access required. <Link href="/">Back home</Link></main>;
  return <SettingsClient />;
}
