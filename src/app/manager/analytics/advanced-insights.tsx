'use client';

import { useEffect, useState } from 'react';

type Insight = {
  method: string;
  summary: { paid_revenue_minor: number; paid_orders: number; unique_customers: number; repeat_customer_rate_pct: number; active_customers: number };
  forecast_total_revenue_minor: number;
  forecast_total_orders: number;
  sales_forecast: { forecast_day: string; projected_revenue_minor: number; projected_paid_orders: number; historical_samples: number }[];
  weekday_profile: { weekday: number; average_revenue_minor: number; average_paid_orders: number; historical_samples: number }[];
  customer_behaviour: { customers_with_paid_orders: number; repeat_customers: number; repeat_customer_rate_pct: number; active_customers_in_period: number };
  recommendations: { title: string; detail: string }[];
};
const money = (n: number) => `Rs ${(Number(n || 0) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export default function AdvancedInsights({ days }: { days: number }) {
  const [data, setData] = useState<Insight | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    setError(''); setData(null);
    fetch(`/api/manager/advanced-insights?days=${days}`, { cache: 'no-store' })
      .then(async r => { const body = await r.json(); if (!r.ok) throw new Error(body.error || 'Could not load advanced insights'); return body as Insight; })
      .then(v => { if (active) setData(v); })
      .catch(e => { if (active) setError(e instanceof Error ? e.message : 'Could not load advanced insights'); });
    return () => { active = false; };
  }, [days]);
  return <section className="my-6 rounded-2xl border border-indigo-400/20 bg-indigo-400/5 p-5">
    <p className="text-xs font-semibold uppercase tracking-wider text-indigo-300">Phase 48 · Advanced business intelligence</p>
    <h3 className="mt-1 text-xl font-semibold">Sales forecast & customer behaviour</h3>
    {error && <p role="status" className="mt-3 text-sm text-amber-200">{error}</p>}
    {!data && !error && <p className="mt-3 text-sm opacity-60">Calculating insights…</p>}
    {data && <>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Metric label="Next 7-day revenue estimate" value={money(data.forecast_total_revenue_minor)} />
        <Metric label="Estimated paid orders" value={String(data.forecast_total_orders)} />
        <Metric label="Repeat customer rate" value={`${data.customer_behaviour.repeat_customer_rate_pct}%`} />
        <Metric label="Active customers" value={String(data.customer_behaviour.active_customers_in_period)} />
      </div>
      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <div><h4 className="mb-3 font-semibold">Daily outlook · next 7 days</h4>{data.sales_forecast.map(row => <div key={row.forecast_day} className="flex justify-between gap-3 border-b border-white/10 py-2 text-sm"><span>{new Date(`${row.forecast_day}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}<small className="ml-2 opacity-50">{row.historical_samples} samples</small></span><span className="text-right">{money(row.projected_revenue_minor)}<small className="ml-2 opacity-50">{row.projected_paid_orders} orders</small></span></div>)}</div>
        <div><h4 className="mb-3 font-semibold">Historical weekday patterns</h4>{data.weekday_profile.map(row => <div key={row.weekday} className="flex justify-between border-b border-white/10 py-2 text-sm"><span>{weekdays[row.weekday]}<small className="ml-2 opacity-50">{row.historical_samples} samples</small></span><span>{money(row.average_revenue_minor)} avg.</span></div>)}</div>
      </div>
      <div className="mt-5 rounded-xl bg-black/10 p-4"><h4 className="font-semibold">Customer behaviour</h4><p className="mt-1 text-sm opacity-70">{data.customer_behaviour.repeat_customers} of {data.customer_behaviour.customers_with_paid_orders} customers with paid orders have ordered more than once. {data.customer_behaviour.active_customers_in_period} customers ordered within the selected period.</p></div>
      <div className="mt-5 grid gap-2 sm:grid-cols-2">{data.recommendations.map((item, i) => <div key={i} className="rounded-xl border border-white/10 p-3"><p className="text-sm font-semibold">{item.title}</p><p className="mt-1 text-xs opacity-70">{item.detail}</p></div>)}</div>
      <p className="mt-4 text-xs opacity-50">{data.method} Small or missing historical samples can make estimates unreliable. Customer statistics use paid orders only.</p>
    </>}
  </section>;
}
function Metric({ label, value }: { label: string; value: string }) { return <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3"><p className="text-xs opacity-60">{label}</p><p className="mt-2 text-xl font-semibold">{value}</p></div>; }
