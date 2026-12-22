import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import MenuManager from './ui';
export const dynamic='force-dynamic';
export default async function OwnerMenuPage(){const supabase=await createClient();const {data:{user}}=await supabase.auth.getUser();if(!user)return <main className="p-8">Please sign in.</main>;const {data}=await supabase.from('restaurant_memberships').select('role,is_active').eq('user_id',user.id).eq('is_active',true);if(!data?.some(x=>x.role==='owner'||x.role==='manager'))return <main className="p-8">Owner or manager access required. <Link href="/">Back home</Link></main>;return <MenuManager/>;}
