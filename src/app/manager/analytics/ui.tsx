'use client';

import { useEffect, useState } from 'react';
import RestaurantAssistant from '../assistant/assistant';
import FinancialReconciliation from './financial-reconciliation';
import AdvancedInsights from './advanced-insights';

type AiInsights = {
  method: string;
  sales_trend: { recent_7d_revenue_minor: number; previous_7d_revenue_minor: number; recent_7d_paid_orders: number; previous_7d_paid_orders: number; revenue_direction: 'up' | 'down' | 'flat' };
  product_demand_forecast: { menu_item_id: string; item_name: string; units_last_7: number; units_previous_7: number; expected_units_next_7_days: number; trend: string }[];
  peak_order_hours: { hour: number; paid_orders: number }[];
  purchase_suggestions: { inventory_item_id: string; name: string; unit: string; quantity_on_hand: number; reorder_level: number; estimated_used_last_7_days: number; suggested_minimum_restock: number }[];
  recommendations: { priority: string; title: string; detail: string }[];
};

type Analytics = {
  period_days: number;
  currency: string;
  summary: {
    paid_revenue_minor: number;
    paid_order_count: number;
    average_order_value_minor: number;
    recorded_expenses_paisa: number;
    revenue_minus_recorded_expenses_minor: number;
  };
  daily_sales: { day: string; revenue_minor: number; paid_orders: number }[];
  top_products: { menu_item_id: string; item_name: string; units_sold: number; sales_minor: number }[];
  low_stock: { id: string; name: string; unit: string; quantity_on_hand: number; reorder_level: number }[];
  expenses_by_category: { category: string; amount_paisa: number }[];
  forecast: {
    method: string;
    average_daily_paid_revenue_minor: number;
    projected_next_7_days_revenue_minor: number;
    top_products_expected_units_next_7_days: { menu_item_id: string; item_name: string; average_units_per_day: number; projected_units_next_7_days: number }[];
  };
};

const money = (minor: number) => `Rs ${(Number(minor || 0) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

export default function AnalyticsClient() {
  const [days, setDays] = useState(30);
  const [data, setData] = useState<Analytics | null>(null);
  const [ai, setAi] = useState<AiInsights | null>(null);
  const [aiError, setAiError] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setAiError('');
    fetch(`/api/manager/ai-insights?days=${days}`, { cache: 'no-store' })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || 'Could not load AI insights');
        return payload as AiInsights;
      })
      .then((payload) => { if (active) setAi(payload); })
      .catch((reason: unknown) => { if (active) setAiError(reason instanceof Error ? reason.message : 'Could not load AI insights'); });
    return () => { active = false; };
  }, [days]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    fetch(`/api/manager/analytics?days=${days}`, { cache: 'no-store' })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || 'Could not load analytics');
        return payload as Analytics;
      })
      .then((payload) => { if (active) setData(payload); })
      .catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : 'Could not load analytics'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [days]);

  return <main className="mx-auto max-w-6xl px-5 pb-12 md:px-10">
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <div><p className="text-sm opacity-70">Restaurant performance</p><h2 className="text-2xl font-semibold">Analytics overview</h2></div>
      <select aria-label="Analytics period" value={days} onChange={(e) => setDays(Number(e.target.value))} className="rounded-xl border border-white/15 bg-neutral-900 px-4 py-2 text-sm">
        <option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option>
      </select>
    </div>
    <section className="mb-6 rounded-2xl border border-white/10 bg-white/[0.02] p-4">
      <div className="mb-3"><h3 className="font-semibold">Download reports (CSV)</h3><p className="text-xs opacity-60">Exports use paid orders for sales and recorded stock/expense movements for operational reports.</p></div>
      <div className="flex flex-wrap gap-2">
        {([['sales', 'Daily sales'], ['products', 'Top products'], ['inventory', 'Ingredient usage'], ['wastage', 'Wastage'], ['expenses', 'Expenses']] as const).map(([type, label]) => (
          <a key={type} href={`/api/manager/reports/export?type=${type}&days=${days}`} className="rounded-xl border border-white/15 px-3 py-2 text-sm hover:bg-white/10">↓ {label}</a>
        ))}
      </div>
    </section>
    <FinancialReconciliation days={days} />
    <AdvancedInsights days={days} />
    {loading && <p className="rounded-2xl border border-white/10 p-5">Loading business insights…</p>}
    {error && <div role="alert" className="rounded-2xl border border-amber-400/30 bg-amber-400/10 p-5 text-sm">{error}</div>}
    {data && !loading && <>
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Metric label="Paid revenue" value={money(data.summary.paid_revenue_minor)} detail={`${data.summary.paid_order_count} paid orders`} />
        <Metric label="Average order value" value={money(data.summary.average_order_value_minor)} detail={`Last ${days} days`} />
        <Metric label="Recorded expenses" value={money(data.summary.recorded_expenses_paisa)} detail="Expenses entered in the system" />
        <Metric label="Revenue less expenses" value={money(data.summary.revenue_minus_recorded_expenses_minor)} detail="Before food cost, tax and other unrecorded costs" />
      </section>

      <section className="mt-6 grid gap-5 lg:grid-cols-2">
        <Panel title="Daily paid sales">
          <div className="space-y-3">{data.daily_sales.slice(-14).map((row) => {
            const max = Math.max(1, ...data.daily_sales.map((item) => item.revenue_minor));
            return <div key={row.day} className="grid grid-cols-[76px_1fr_auto] items-center gap-3 text-xs">
              <span className="opacity-70">{new Date(`${row.day}T00:00:00`).toLocaleDateString()}</span>
              <div className="h-2 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-emerald-400" style={{ width: `${Math.max(0, row.revenue_minor / max * 100)}%` }} /></div>
              <span className="tabular-nums">{money(row.revenue_minor)}</span>
            </div>;
          })}</div>
        </Panel>
        <Panel title="Best-selling menu items">
          {data.top_products.length ? <div className="space-y-3">{data.top_products.map((item) => <div key={item.menu_item_id} className="flex justify-between gap-4 text-sm"><div><p className="font-medium">{item.item_name}</p><p className="text-xs opacity-60">{item.units_sold} units sold</p></div><span className="whitespace-nowrap">{money(item.sales_minor)}</span></div>)}</div> : <Empty>No paid item sales in this period.</Empty>}
        </Panel>
        <Panel title="Low-stock alerts">
          {data.low_stock.length ? <div className="space-y-3">{data.low_stock.map((item) => <div key={item.id} className="flex justify-between gap-4 text-sm"><span className="font-medium">{item.name}</span><span className="text-amber-300">{item.quantity_on_hand} {item.unit} / reorder at {item.reorder_level}</span></div>)}</div> : <Empty>All active inventory items are above their reorder level.</Empty>}
        </Panel>
        <Panel title="Expenses by category">
          {data.expenses_by_category.length ? <div className="space-y-3">{data.expenses_by_category.map((item) => <div key={item.category} className="flex justify-between gap-4 text-sm"><span className="capitalize">{item.category.replaceAll('_', ' ')}</span><span>{money(item.amount_paisa)}</span></div>)}</div> : <Empty>No expenses recorded in this period.</Empty>}
        </Panel>
      </section>

      <section className="mt-6 rounded-2xl border border-sky-400/20 bg-sky-400/5 p-5">
        <p className="text-xs font-semibold uppercase tracking-wider text-sky-300">Demand outlook · next 7 days</p>
        <p className="mt-2 text-2xl font-semibold">{money(data.forecast.projected_next_7_days_revenue_minor)}</p>
        <p className="mt-1 text-sm opacity-70">Estimated revenue from the average daily paid revenue in the selected period.</p>
        {data.forecast.top_products_expected_units_next_7_days.length > 0 && <div className="mt-4 grid gap-2 sm:grid-cols-2">{data.forecast.top_products_expected_units_next_7_days.slice(0, 6).map((item) => <div key={item.menu_item_id} className="rounded-xl bg-black/10 p-3 text-sm"><span>{item.item_name}</span><strong className="float-right">~{item.projected_units_next_7_days} units</strong></div>)}</div>}
        <p className="mt-4 text-xs opacity-60">{data.forecast.method}. Forecasts are directional and need sufficient historical data.</p>
      </section>

      <section className="mt-6 rounded-2xl border border-violet-400/20 bg-violet-400/5 p-5">
        <p className="text-xs font-semibold uppercase tracking-wider text-violet-300">AI-assisted restaurant intelligence</p>
        {aiError && <p role="status" className="mt-3 text-sm opacity-70">{aiError}</p>}
        {ai && <>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <Metric label="7-day revenue trend" value={ai.sales_trend.revenue_direction.toUpperCase()} detail={`${money(ai.sales_trend.recent_7d_revenue_minor)} recent · ${money(ai.sales_trend.previous_7d_revenue_minor)} previous`} />
            <Metric label="Recent paid orders" value={String(ai.sales_trend.recent_7d_paid_orders)} detail={`${ai.sales_trend.previous_7d_paid_orders} in previous 7 days`} />
            <Metric label="Restock suggestions" value={String(ai.purchase_suggestions.length)} detail="Review before purchasing" />
          </div>
          <div className="mt-5 grid gap-5 lg:grid-cols-2">
            <div><h3 className="mb-3 font-semibold">Demand forecast · next 7 days</h3>
              {ai.product_demand_forecast.length ? ai.product_demand_forecast.slice(0, 6).map((item) => <div key={item.menu_item_id} className="flex justify-between gap-3 border-b border-white/10 py-2 text-sm"><span>{item.item_name}<small className="ml-2 opacity-50">{item.trend}</small></span><strong>~{item.expected_units_next_7_days} units</strong></div>) : <Empty>Not enough paid item history for a demand estimate.</Empty>}
            </div>
            <div><h3 className="mb-3 font-semibold">Peak order hours</h3>
              {ai.peak_order_hours.length ? ai.peak_order_hours.map((item) => <div key={item.hour} className="flex justify-between border-b border-white/10 py-2 text-sm"><span>{String(item.hour).padStart(2, '0')}:00–{String((item.hour + 1) % 24).padStart(2, '0')}:00</span><strong>{item.paid_orders} paid orders</strong></div>) : <Empty>No peak-hour data available.</Empty>}
            </div>
          </div>
          <div className="mt-5"><h3 className="mb-3 font-semibold">Business recommendations</h3><div className="grid gap-2 sm:grid-cols-2">{ai.recommendations.map((item, index) => <div key={`${item.title}-${index}`} className="rounded-xl bg-black/10 p-3"><p className="text-sm font-semibold">{item.title}</p><p className="mt-1 text-xs opacity-70">{item.detail}</p></div>)}</div></div>
          {ai.purchase_suggestions.length > 0 && <div className="mt-5"><h3 className="mb-3 font-semibold">Suggested ingredient restock review</h3>{ai.purchase_suggestions.slice(0, 8).map((item) => <div key={item.inventory_item_id} className="flex justify-between gap-3 border-b border-white/10 py-2 text-sm"><span>{item.name}<small className="ml-2 opacity-50">Used {item.estimated_used_last_7_days} {item.unit} / 7d</small></span><strong>{item.suggested_minimum_restock} {item.unit} minimum</strong></div>)}</div>}
          <p className="mt-4 text-xs opacity-50">{ai.method} Estimates use recorded paid orders and configured recipes; they are not guaranteed predictions or automatic purchase orders.</p>
        </>}
      </section>
    </>}
    <RestaurantAssistant days={days} />
    <p className="mt-6 text-xs opacity-50">Amounts are shown in NPR. Revenue includes paid orders only. “Revenue less expenses” is not net profit; cost of goods sold, taxes, fees and unrecorded expenses are not deducted.</p>
  </main>;
}

function Metric({ label, value, detail }: { label: string; value: string; detail: string }) {
  return <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4"><p className="text-xs opacity-60">{label}</p><p className="mt-2 text-2xl font-semibold">{value}</p><p className="mt-1 text-xs opacity-60">{detail}</p></div>;
}
function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-5"><h3 className="mb-4 font-semibold">{title}</h3>{children}</section>;
}
function Empty({ children }: { children: React.ReactNode }) { return <p className="text-sm opacity-60">{children}</p>; }
