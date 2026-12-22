'use client';
import Link from 'next/link';
import { FormEvent, useEffect, useMemo, useState } from 'react';
type Availability = { duration_minutes: number; timezone: string; slots: string[] };
export default function ReservationForm({ slug }: { slug: string }) {
  const [date, setDate] = useState(''); const [startsAt, setStartsAt] = useState(''); const [guests, setGuests] = useState(2);
  const [name, setName] = useState(''); const [email, setEmail] = useState(''); const [note, setNote] = useState('');
  const [availability, setAvailability] = useState<Availability | null>(null); const [loadingSlots, setLoadingSlots] = useState(false);
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const [result, setResult] = useState<{confirmation_code:string;status:string;starts_at:string;ends_at:string}|null>(null);
  const minDate = useMemo(() => { const d = new Date(); d.setMinutes(d.getMinutes()+30); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; }, []);
  useEffect(() => {
    if (!date) { setAvailability(null); setStartsAt(''); return; }
    const controller = new AbortController(); setLoadingSlots(true); setAvailability(null); setStartsAt('');
    fetch(`/api/public/reservation-availability?slug=${encodeURIComponent(slug)}&date=${encodeURIComponent(date)}&guests=${guests}`, { cache:'no-store', signal:controller.signal })
      .then(async r => { const d = await r.json(); if (!r.ok) throw new Error(d.error || 'Could not load available times.'); return d as Availability; })
      .then(d => setAvailability(d)).catch(e => { if (e.name !== 'AbortError') setError(e instanceof Error ? e.message : 'Could not load available times.'); })
      .finally(() => { if (!controller.signal.aborted) setLoadingSlots(false); });
    return () => controller.abort();
  }, [slug,date,guests]);
  async function submit(e: FormEvent) { e.preventDefault(); if (busy || !startsAt) return; setBusy(true); setError('');
    try { const response = await fetch('/api/public/reservations',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({slug,startsAt,guestCount:guests,customerName:name,customerEmail:email,note:note||null})}); const data=await response.json(); if(!response.ok) throw new Error(data.error||'Could not reserve a table.'); setResult(data); }
    catch(err){setError(err instanceof Error?err.message:'Could not reserve a table.');} finally{setBusy(false);} }
  return <main className="min-h-screen px-5 py-10 text-white"><div className="mx-auto max-w-xl"><Link href={`/r/${slug}`} className="text-sm text-amber-300">← Back to restaurant</Link><p className="mt-8 text-xs font-bold tracking-[.25em] text-amber-300">SMART DINE AI · TABLE BOOKING</p><h1 className="mt-2 text-3xl font-black">Reserve a table</h1><p className="mt-2 text-sm text-white/60">Choose from available times during the restaurant&apos;s opening hours. Reservations are held for the duration shown below.</p>
    {result ? <section className="mt-7 rounded-2xl border border-emerald-400/30 bg-emerald-400/10 p-6"><h2 className="text-xl font-bold">Reservation request received</h2><p className="mt-2 text-sm text-white/70">Your request is pending restaurant confirmation.</p><p className="mt-4 text-sm">Confirmation code</p><p className="mt-1 font-mono text-2xl font-bold tracking-widest">{result.confirmation_code}</p><p className="mt-3 text-sm text-white/60">{new Intl.DateTimeFormat([], {dateStyle:'medium',timeStyle:'short',timeZone:availability?.timezone}).format(new Date(result.starts_at))} – {new Intl.DateTimeFormat([], {timeStyle:'short',timeZone:availability?.timezone}).format(new Date(result.ends_at))}</p></section> : <form onSubmit={submit} className="mt-7 space-y-4 rounded-2xl border border-white/10 bg-white/5 p-5">
      <label className="block text-sm">Date<input required type="date" min={minDate} value={date} onChange={e=>setDate(e.target.value)} className="mt-2 block w-full rounded-xl border border-white/10 bg-black/20 p-3"/></label>
      <label className="block text-sm">Number of guests<select value={guests} onChange={e=>setGuests(Number(e.target.value))} className="mt-2 block w-full rounded-xl border border-white/10 bg-black/20 p-3">{Array.from({length:30},(_,i)=>i+1).map(n=><option key={n} value={n}>{n}</option>)}</select></label>
      <label className="block text-sm">Available time{availability&&<span className="ml-2 text-white/50">({availability.duration_minutes} minutes)</span>}<select required value={startsAt} onChange={e=>setStartsAt(e.target.value)} disabled={!date||loadingSlots||!availability?.slots.length} className="mt-2 block w-full rounded-xl border border-white/10 bg-black/20 p-3"><option value="">{loadingSlots?'Checking availability…':!date?'Choose a date first':!availability?.slots.length?'No available times':'Choose a time'}</option>{availability?.slots.map(slot=><option key={slot} value={slot}>{new Intl.DateTimeFormat([], {hour:'2-digit',minute:'2-digit',timeZone:availability.timezone}).format(new Date(slot))}</option>)}</select></label>
      <label className="block text-sm">Your name<input required minLength={2} maxLength={100} value={name} onChange={e=>setName(e.target.value)} className="mt-2 block w-full rounded-xl border border-white/10 bg-black/20 p-3"/></label>
      <label className="block text-sm">Email address<input required type="email" maxLength={254} value={email} onChange={e=>setEmail(e.target.value)} className="mt-2 block w-full rounded-xl border border-white/10 bg-black/20 p-3"/></label>
      <label className="block text-sm">Special request (optional)<textarea maxLength={500} rows={3} value={note} onChange={e=>setNote(e.target.value)} className="mt-2 block w-full rounded-xl border border-white/10 bg-black/20 p-3"/></label>
      {error&&<p role="alert" className="text-sm text-red-300">{error}</p>}<button disabled={busy||!startsAt||loadingSlots} className="w-full rounded-xl bg-amber-300 px-4 py-3 font-bold text-black disabled:opacity-50">{busy?'Submitting…':'Request reservation'}</button>
      <p className="text-xs text-white/50">No online payment or deposit is collected. The restaurant will confirm your reservation by email.</p>
    </form>}</div></main>;
}
