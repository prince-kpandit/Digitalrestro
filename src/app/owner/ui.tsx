'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

type Overview = {
  generated_at: string;
  today: { orders: number; open_orders: number; paid_revenue_minor: number; paid_orders: number; unpaid_orders: number };
  payment_preferences: { cash_orders: number; counter_orders: number };
  order_states: { placed: number; accepted: number; preparing: number; ready: number };
  active_staff: number;
};
const money = (minor: number) => `Rs ${(Number(minor || 0) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

export default function OwnerDashboard() {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const response = await fetch('/api/owner/overview', { cache: 'no-store' });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || 'Could not load owner overview');
        if (active) { setData(payload as Overview); setError(''); }
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : 'Could not load owner overview');
      } finally { if (active) setLoading(false); }
    };
    void load();
    const timer = window.setInterval(load, 30000);
    return () => { active = false; window.clearInterval(timer); };
  }, []);

  return <main className="min-h-screen px-5 py-8 md:px-10">
    <div className="mx-auto max-w-6xl">
      <Link href="/" className="text-sm text-amber-300">← SMART DINE AI</Link>
      <div className="mt-8 flex flex-wrap items-end justify-between gap-4">
        <div><p className="text-xs font-bold tracking-[.25em] text-amber-300">OWNER CONTROL CENTER</p><h1 className="mt-2 text-3xl font-black">Restaurant overview</h1><p className="mt-2 text-sm text-white/60">Today’s operations and payment snapshot · auto-refreshes every 30 seconds</p></div>
        <div className="flex flex-wrap gap-2"><Link className="rounded-xl border border-white/15 px-4 py-2 text-sm" href="/owner/settings">Restaurant settings</Link><Link className="rounded-xl border border-white/15 px-4 py-2 text-sm" href="/owner/reservations">Reservations</Link><Link className="rounded-xl border border-white/15 px-4 py-2 text-sm" href="/owner/menu">Menu management</Link><Link className="rounded-xl border border-white/15 px-4 py-2 text-sm" href="/owner/staff">Staff & shifts</Link><Link className="rounded-xl border border-white/15 px-4 py-2 text-sm" href="/staff/orders">Staff orders</Link><Link className="rounded-xl border border-white/15 px-4 py-2 text-sm" href="/manager/analytics">Business analytics</Link><Link className="rounded-xl border border-white/15 px-4 py-2 text-sm" href="/manager/offers">Offers</Link></div>
      </div>
      {loading && <p className="mt-6 rounded-2xl border border-white/10 p-5">Loading owner overview…</p>}
      {error && <p role="alert" className="mt-6 rounded-2xl border border-amber-400/30 bg-amber-400/10 p-5 text-sm">{error}</p>}
      {data && <>
        <section className="mt-7 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Metric label="Today's orders" value={data.today.orders.toLocaleString()} detail={`${data.today.open_orders} currently open`} />
          <Metric label="Today's paid revenue" value={money(data.today.paid_revenue_minor)} detail={`${data.today.paid_orders} paid orders`} />
          <Metric label="Unpaid orders today" value={data.today.unpaid_orders.toLocaleString()} detail="Payment not yet confirmed" />
          <Metric label="Active staff" value={data.active_staff.toLocaleString()} detail="Active non-owner memberships" />
        </section>
        <section className="mt-5 grid gap-4 lg:grid-cols-2">
          <Panel title="Live order pipeline"><div className="grid grid-cols-2 gap-3">{Object.entries(data.order_states).map(([state, count]) => <div key={state} className="rounded-xl bg-white/5 p-4"><p className="text-sm capitalize text-white/60">{state}</p><p className="mt-1 text-2xl font-bold">{count}</p></div>)}</div><p className="mt-3 text-xs text-white/50">Counts include all currently matching order states.</p></Panel>
          <Panel title="Payment preference today"><div className="space-y-4"><Bar label="Cash" count={data.payment_preferences.cash_orders} total={data.payment_preferences.cash_orders + data.payment_preferences.counter_orders} /><Bar label="Pay at Counter" count={data.payment_preferences.counter_orders} total={data.payment_preferences.cash_orders + data.payment_preferences.counter_orders} /></div><p className="mt-4 text-xs text-white/50">These are customer preferences, not proof of payment. eSewa and other digital payments are handled physically at the restaurant counter.</p></Panel>
        </section>
        <p className="mt-5 text-xs text-white/40">Updated {new Date(data.generated_at).toLocaleString()}. Revenue includes paid, non-cancelled orders created today. Amounts are NPR.</p>
      </>}
      <p className="mt-8 text-xs text-white/40">Owner-only dashboard. All figures are scoped to the authenticated owner’s active restaurant membership.</p>
    </div>
  </main>;
}
function Metric({label,value,detail}:{label:string;value:string;detail:string}) { return <div className="rounded-2xl border border-white/10 bg-white/[.03] p-5"><p className="text-xs text-white/55">{label}</p><p className="mt-2 text-2xl font-bold">{value}</p><p className="mt-1 text-xs text-white/45">{detail}</p></div>; }
function Panel({title,children}:{title:string;children:React.ReactNode}) { return <section className="rounded-2xl border border-white/10 p-5"><h2 className="mb-5 font-semibold">{title}</h2>{children}</section>; }
function Bar({label,count,total}:{label:string;count:number;total:number}) { const pct = total ? count / total * 100 : 0; return <div><div className="mb-2 flex justify-between text-sm"><span>{label}</span><strong>{count}</strong></div><div className="h-2 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-amber-300" style={{width:`${pct}%`}} /></div></div>; }
