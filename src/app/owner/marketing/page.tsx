import { createClient } from '@/lib/supabase/server';
import MarketingDashboard from './ui';
export const dynamic = 'force-dynamic';
export default async function MarketingPage() { const supabase = await createClient(); const { data: { user } } = await supabase.auth.getUser(); if (!user) return <main className="p-6">Please sign in.</main>; const { data } = await supabase.from('restaurant_memberships').select('role,is_active').eq('user_id', user.id).eq('is_active', true); if (!data || data.length !== 1 || !['owner','manager'].includes(data[0].role)) return <main className="p-6">Owner or manager access required.</main>; return <MarketingDashboard />; }
