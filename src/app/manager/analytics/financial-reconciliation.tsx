'use client';
import { useEffect, useState } from 'react';

type Report = {
  summary: {
    paid_revenue_minor: number; paid_orders: number; outstanding_minor: number; outstanding_orders: number;
    cancelled_value_minor: number; cancelled_orders: number; cash_paid_minor: number; cash_paid_orders: number;
    counter_paid_minor: number; counter_paid_orders: number; issued_invoices: number;
  };
  daily: { day: string; paid_revenue_minor: number; paid_orders: number; cash_minor: number; counter_minor: number }[];
};
const money = (value: number) => `Rs ${(Number(value || 0) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export default function FinancialReconciliation({ days }: { days: number }) {
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    setLoading(true); setError('');
    fetch(`/api/manager/financial-reconciliation?days=${days}`, { cache: 'no-store' })
      .then(async response => { const body = await response.json(); if (!response.ok) throw new Error(body.error || 'Could not load reconciliation'); return body as Report; })
      .then(body => { if (active) setReport(body); })
      .catch(reason => { if (active) setError(reason instanceof Error ? reason.message : 'Could not load reconciliation'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [days]);
  return <section className="mt-6 rounded-2xl border border-emerald-400/20 bg-emerald-400/[0.04] p-5">
    <div className="mb-4"><p className="text-xs font-semibold uppercase tracking-wider text-emerald-300">Phase 42 · Financial control</p><h3 className="text-xl font-semibold">Financial reconciliation</h3><p className="text-xs opacity-60">Only staff-confirmed paid orders count as revenue. Unpaid cash/counter selections remain outstanding.</p></div>
    {loading && <p className="text-sm opacity-70">Loading reconciliation…</p>}
    {error && <p role="alert" className="rounded-xl border border-amber-400/30 p-3 text-sm">{error}</p>}
    {report && !loading && <>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Metric label="Paid revenue" value={money(report.summary.paid_revenue_minor)} detail={`${report.summary.paid_orders} paid orders`} />
        <Metric label="Outstanding orders" value={money(report.summary.outstanding_minor)} detail={`${report.summary.outstanding_orders} unpaid orders`} />
        <Metric label="Cash received" value={money(report.summary.cash_paid_minor)} detail={`${report.summary.cash_paid_orders} orders`} />
        <Metric label="Paid at counter" value={money(report.summary.counter_paid_minor)} detail={`${report.summary.counter_paid_orders} orders`} />
        <Metric label="Cancelled order value" value={money(report.summary.cancelled_value_minor)} detail={`${report.summary.cancelled_orders} cancelled orders`} />
        <Metric label="Invoices issued" value={String(report.summary.issued_invoices)} detail={`Last ${days} days`} />
      </div>
      <div className="mt-5"><h4 className="mb-3 text-sm font-semibold">Daily collection split</h4><div className="space-y-2">{report.daily.slice(-14).map(row => <div key={row.day} className="grid grid-cols-[75px_1fr_auto] items-center gap-3 text-xs"><span className="opacity-70">{new Date(`${row.day}T00:00:00`).toLocaleDateString()}</span><div className="h-2 overflow-hidden rounded-full bg-white/10"><div className="flex h-full" style={{ width: `${Math.max(0, row.paid_revenue_minor / Math.max(1, ...report.daily.map(item => item.paid_revenue_minor)) * 100)}%` }}><div className="h-full bg-emerald-400" style={{ width: `${row.paid_revenue_minor ? row.cash_minor / row.paid_revenue_minor * 100 : 0}%` }} /><div className="h-full bg-sky-400" style={{ width: `${row.paid_revenue_minor ? row.counter_minor / row.paid_revenue_minor * 100 : 0}%` }} /></div></div><span className="tabular-nums">{money(row.paid_revenue_minor)}</span></div>)}</div><p className="mt-3 text-xs opacity-60">Green: cash · Blue: paid at counter</p></div>
    </>}
  </section>;
}
function Metric({ label, value, detail }: { label: string; value: string; detail: string }) { return <div className="rounded-xl border border-white/10 bg-black/10 p-3"><p className="text-xs opacity-60">{label}</p><p className="mt-1 text-lg font-semibold">{value}</p><p className="mt-1 text-xs opacity-60">{detail}</p></div>; }
