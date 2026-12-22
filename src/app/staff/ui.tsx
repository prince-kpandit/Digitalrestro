'use client';
import { useEffect, useState } from 'react';
import { createBrowserSupabase } from '@/lib/supabase/browser';
type ServiceRequest={id:string;status:string;request_type:string;note?:string|null;restaurant_tables?:{display_name?:string|null;table_code?:string|null}[]|null};
export default function StaffBoard({ initialRequests }: { initialRequests: ServiceRequest[] }) {
  const [requests, setRequests] = useState(initialRequests); const [busy, setBusy] = useState<string | null>(null);
  async function refresh() { const r = await fetch('/api/staff/requests', { cache: 'no-store' }); if (r.ok) { const d = await r.json(); setRequests(d.requests ?? []); } }
  async function update(id: string, status: 'claimed' | 'completed') { setBusy(id); try { const r = await fetch('/api/staff/requests/update', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ requestId: id, status }) }); if (r.ok) await refresh(); } finally { setBusy(null); } }
  useEffect(() => { const s = createBrowserSupabase(); const c = s.channel('staff-requests').on('postgres_changes', { event: '*', schema: 'public', table: 'service_requests' }, refresh).subscribe(); const t = setInterval(refresh, 15000); return () => { clearInterval(t); s.removeChannel(c); }; }, []);
  return <main className="min-h-screen bg-slate-950 p-4 text-white md:p-6"><header className="mb-6 flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-2xl font-bold">Staff Service Desk</h1><p className="text-slate-400">Guest requests and table assistance · live updates</p></div><a href="/staff/orders" className="rounded-xl bg-white px-4 py-2 font-semibold text-slate-900">Manage Orders →</a></header>
    <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{requests.map((r: ServiceRequest) => <article key={r.id} className="rounded-2xl border border-slate-700 bg-slate-900 p-4">
      <b>{(Array.isArray(r.restaurant_tables) ? r.restaurant_tables[0]?.display_name : r.restaurant_tables?.display_name) ?? (Array.isArray(r.restaurant_tables) ? r.restaurant_tables[0]?.table_code : r.restaurant_tables?.table_code) ?? 'Table'}</b><span className="float-right text-xs uppercase text-amber-300">{r.status}</span><h2 className="mt-3 text-lg font-semibold">{String(r.request_type).replaceAll('_', ' ')}</h2>{r.note && <p className="mt-1 text-sm text-slate-300">{r.note}</p>}
      <div className="mt-4 flex gap-2">{r.status === 'open' && <button disabled={busy === r.id} onClick={() => update(r.id, 'claimed')} className="flex-1 rounded-lg bg-white px-3 py-2 font-semibold text-slate-900">Claim</button>}
        <button disabled={busy === r.id} onClick={() => update(r.id, 'completed')} className="flex-1 rounded-lg bg-emerald-600 px-3 py-2 font-semibold">Complete</button></div>
    </article>)}{!requests.length && <p className="text-slate-400">No open guest requests.</p>}</section></main>;
}
