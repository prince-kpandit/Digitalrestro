import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import OwnerDashboard from './ui';

export const dynamic = 'force-dynamic';

export default async function OwnerPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return <main className="mx-auto max-w-6xl p-6">Please sign in to access the owner dashboard.</main>;
  const { data: memberships } = await supabase.from('restaurant_memberships')
    .select('restaurant_id,role,is_active').eq('user_id', user.id).eq('is_active', true);
  if (!memberships?.length || memberships.length !== 1 || memberships[0].role !== 'owner') {
    return <main className="mx-auto max-w-6xl p-6"><p>Owner access required. Select a single active owner workspace.</p><Link className="mt-4 inline-block underline" href="/">Back to home</Link></main>;
  }
  return <OwnerDashboard />;
}
