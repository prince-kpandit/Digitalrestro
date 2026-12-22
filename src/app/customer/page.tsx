import ClaimOrderForm from './claim-form';
import MarketingPreferences from './marketing-preferences';
import CustomerOrderRealtime from './order-realtime';
import { createClient } from '@/lib/supabase/server';
import { redirect } from 'next/navigation';
export const dynamic = 'force-dynamic';
export default async function CustomerPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/customer/sign-in');
  const [{ data: profile }, { data: orders }, { data: favorites }, { data: ledger }] = await Promise.all([
    supabase.from('customer_profiles').select('display_name,birthday,marketing_opt_in,order_email_notifications').eq('user_id', user.id).maybeSingle(),
    supabase.from('orders').select('id,state,payment_state,total_minor,currency,created_at').eq('customer_id', user.id).order('created_at', { ascending: false }).limit(20),
    supabase.from('customer_favorites').select('restaurant_id,menu_item_id,menu_items(name,price_minor,currency,image_url)').eq('customer_id', user.id).limit(20),
    supabase.from('loyalty_transactions').select('points').eq('customer_id', user.id),
  ]);
  const points = (ledger ?? []).reduce((sum, row) => sum + row.points, 0);
  return <main className="mx-auto min-h-screen max-w-5xl p-6 text-white"><header className="mb-8"><p className="text-xs uppercase tracking-widest text-cyan-300">Smart Dine AI</p><h1 className="mt-2 text-3xl font-bold">Your customer account</h1><p className="mt-2 text-white/60">{profile?.display_name || user.email || 'Welcome back'}</p><a href="/customer/sign-in" className="mt-3 inline-block text-sm text-cyan-300">Account sign-in</a></header>
    <CustomerOrderRealtime customerId={user.id} />
    <section className="mb-8 grid gap-4 sm:grid-cols-3"><div className="rounded-2xl border border-white/10 bg-white/5 p-5"><p className="text-sm text-white/60">Loyalty points</p><p className="mt-2 text-3xl font-bold">{points}</p></div><div className="rounded-2xl border border-white/10 bg-white/5 p-5"><p className="text-sm text-white/60">Linked orders</p><p className="mt-2 text-3xl font-bold">{orders?.length ?? 0}</p></div><div className="rounded-2xl border border-white/10 bg-white/5 p-5"><p className="text-sm text-white/60">Favorite items</p><p className="mt-2 text-3xl font-bold">{favorites?.length ?? 0}</p></div></section>
    <section className="mb-8"><h2 className="mb-3 text-xl font-semibold">Recent orders</h2>{!orders?.length ? <p className="rounded-xl border border-white/10 p-4 text-white/60">No linked orders yet. Sign in and link an order using its order ID and the restaurant QR details.</p> : <div className="space-y-2">{orders.map((order) => <article key={order.id} className="flex flex-wrap justify-between gap-2 rounded-xl border border-white/10 p-4"><span>#{order.id.slice(0, 8)} · {order.state} · {order.payment_state}</span><strong>{order.currency} {(order.total_minor / 100).toFixed(2)}</strong></article>)}</div>}</section>
    <ClaimOrderForm />
    <MarketingPreferences initialBirthday={profile?.birthday ?? null} initialOptIn={profile?.marketing_opt_in ?? false} initialOrderEmail={profile?.order_email_notifications ?? false} />
    <section className="mt-8"><h2 className="mb-3 text-xl font-semibold">Favorite items</h2>{!favorites?.length ? <p className="text-white/60">Your saved menu items will appear here.</p> : <div className="grid gap-3 sm:grid-cols-2">{favorites.map((favorite) => <article key={`${favorite.restaurant_id}-${favorite.menu_item_id}`} className="rounded-xl border border-white/10 p-4">{(favorite.menu_items as {name?:string}|null)?.name ?? 'Menu item'}</article>)}</div>}</section>
  </main>;
}
