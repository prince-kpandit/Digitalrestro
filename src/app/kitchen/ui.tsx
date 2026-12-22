'use client';
import { useEffect, useMemo, useState } from 'react';
type OrderItem={id:string;quantity:number;item_name_snapshot:string;option_snapshot?:{name:string}[];notes?:string|null};
type Order={id:string;state:string;payment_method:string;payment_state:string;currency?:string;total_minor?:number;customer_note?:string|null;restaurant_tables?:{display_name?:string|null;table_code?:string|null}[]|null;order_items?:OrderItem[]};
const next: Record<string, string> = { placed: 'accepted', accepted: 'preparing', preparing: 'ready', ready: 'served' };
export default function KitchenBoard({ initialOrders, title = 'Kitchen Display', canConfirmPayments = false }: { initialOrders: Order[]; title?: string; canConfirmPayments?: boolean }) {
  const [orders, setOrders] = useState(initialOrders);
  const [busy, setBusy] = useState<string | null>(null);
  const [invoiceLinks, setInvoiceLinks] = useState<Record<string,string>>({});
  const [billingError, setBillingError] = useState<string | null>(null);
  const columns = useMemo(() => ({
    placed: orders.filter(o => o.state === 'placed'), accepted: orders.filter(o => o.state === 'accepted'),
    preparing: orders.filter(o => o.state === 'preparing'), ready: orders.filter(o => o.state === 'ready'),
  }), [orders]);
  async function confirmPayment(order: Order) {
    setBusy(order.id);
    try {
      const res = await fetch('/api/staff/payments/confirm', { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ orderId: order.id, method: order.payment_method === 'counter' ? 'counter' : 'cash', idempotencyKey: crypto.randomUUID().replaceAll('-', '') }) });
      if (res.ok) { setOrders(v => v.map(o => o.id === order.id ? { ...o, payment_state: 'paid' } : o)); const inv = await fetch('/api/staff/invoices',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({orderId:order.id})}); const data=await inv.json(); if(inv.ok) setInvoiceLinks(v=>({...v,[order.id]:`/staff/invoices/${data.invoice_id}`})); else setBillingError(data.error||'Payment confirmed, but invoice could not be issued.'); } else { const data=await res.json().catch(()=>({})); setBillingError(data.error||'Payment confirmation failed.'); }
    } finally { setBusy(null); }
  }
  async function issueInvoice(order: Order) { setBusy(order.id); setBillingError(null); try { const res=await fetch('/api/staff/invoices',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({orderId:order.id})}); const data=await res.json(); if(!res.ok) throw Error(data.error||'Invoice issue failed'); setInvoiceLinks(v=>({...v,[order.id]:`/staff/invoices/${data.invoice_id}`})); } catch(e) { setBillingError(e instanceof Error?e.message:'Invoice issue failed.'); } finally { setBusy(null); } }
  async function transition(id: string, status: string) {
    setBusy(id);
    try {
      const res = await fetch('/api/kitchen/transition', { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ orderId: id, status, idempotencyKey: crypto.randomUUID() }) });
      if (res.ok) setOrders(v => v.map(o => o.id === id ? { ...o, state: status } : o));
    } finally { setBusy(null); }
  }
  useEffect(() => {
    const timer = setInterval(async () => {
      if (document.visibilityState !== 'visible') return;
      try { const res = await fetch('/api/kitchen/orders', { cache: 'no-store' });
        if (res.ok) { const data = await res.json(); setOrders(data.orders ?? []); }
      } catch { /* Keep the last known board; the next poll retries. */ }
    }, 5000);
    return () => clearInterval(timer);
  }, []);
  return <main className="min-h-screen bg-slate-950 p-4 text-white md:p-6">
    {billingError && <p role="alert" className="mb-4 rounded-lg bg-red-900/40 p-3 text-sm text-red-200">{billingError}</p>}<header className="mb-5 flex items-center justify-between"><div><h1 className="text-2xl font-bold">{title}</h1><p className="text-slate-400">Live orders · preparation status · payment visibility</p></div><span className="rounded-full bg-emerald-500/20 px-3 py-1 text-sm text-emerald-300">Kitchen Online</span></header>
    <div className="grid gap-4 md:grid-cols-4">{Object.entries(columns).map(([state, list]) => <section key={state} className="rounded-2xl bg-slate-900 p-3">
      <h2 className="mb-3 flex justify-between capitalize"><span>{state}</span><span className="text-slate-400">{list.length}</span></h2><div className="space-y-3">
        {list.map((o: Order) => <article key={o.id} className="rounded-xl border border-slate-700 bg-slate-800 p-3">
          <div className="flex justify-between"><b>{(Array.isArray(o.restaurant_tables) ? o.restaurant_tables[0]?.display_name : o.restaurant_tables?.display_name) ?? (Array.isArray(o.restaurant_tables) ? o.restaurant_tables[0]?.table_code : o.restaurant_tables?.table_code) ?? 'Table'}</b><span className="text-xs text-slate-400">#{String(o.id).slice(0, 8)}</span></div>
          <div className="mt-2 flex flex-wrap gap-2 text-xs"><span className="rounded-full bg-slate-700 px-2 py-1">{o.payment_method === 'counter' ? 'Pay at Counter' : 'Cash'}</span><span className={`rounded-full px-2 py-1 ${o.payment_state === 'paid' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-200'}`}>{o.payment_state ?? 'unpaid'}</span><span className="rounded-full bg-slate-700 px-2 py-1">{o.currency ?? 'NPR'} {((o.total_minor ?? 0) / 100).toFixed(2)}</span></div>
          {o.customer_note && <p className="my-2 rounded-lg bg-amber-500/10 p-2 text-sm text-amber-200">Guest note: {o.customer_note}</p>}
          <ul className="my-3 space-y-1 text-sm">{(o.order_items ?? []).map((i: OrderItem) => <li key={i.id}>{i.quantity}× {i.item_name_snapshot}{i.option_snapshot?.length ? ` · ${i.option_snapshot.map((option) => option.name).join(', ')}` : ''}{i.notes ? ` · ${i.notes}` : ''}</li>)}</ul>
          <div className="flex gap-2"><button disabled={busy === o.id} onClick={() => transition(o.id, next[o.state])} className="flex-1 rounded-lg bg-white px-3 py-2 font-semibold capitalize text-slate-900 disabled:opacity-50">
            {busy === o.id ? 'Updating…' : state === 'ready' ? 'Mark Served' : `Mark ${next[o.state]}`}</button>{o.state === 'placed' && <button disabled={busy === o.id} onClick={() => transition(o.id, 'cancelled')} className="rounded-lg border border-red-500/50 px-3 py-2 text-sm font-semibold text-red-300 disabled:opacity-50">Reject</button>}</div>{invoiceLinks[o.id] ? <a href={invoiceLinks[o.id]} className="mt-2 block w-full rounded-lg border border-emerald-500/40 px-3 py-2 text-center text-sm font-semibold text-emerald-300">View / Print Invoice</a> : canConfirmPayments && o.payment_state === 'paid' && <button disabled={busy===o.id} onClick={()=>issueInvoice(o)} className="mt-2 w-full rounded-lg border border-emerald-500/40 px-3 py-2 text-sm font-semibold text-emerald-300">Create / View Invoice</button>}{canConfirmPayments && o.payment_state !== 'paid' && <button disabled={busy === o.id} onClick={() => confirmPayment(o)} className="mt-2 w-full rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold disabled:opacity-50">{busy === o.id ? 'Processing…' : o.payment_method === 'counter' ? 'Confirm payment received at counter' : 'Confirm cash received'}</button>}
        </article>)}
      </div></section>)}</div>
  </main>;
}
