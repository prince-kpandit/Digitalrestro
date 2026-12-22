'use client';
import { FormEvent, useState } from 'react';
export default function MarketingPreferences({ initialBirthday, initialOptIn, initialOrderEmail }: { initialBirthday: string | null; initialOptIn: boolean; initialOrderEmail: boolean }) {
  const [birthday, setBirthday] = useState(initialBirthday ?? '');
  const [optIn, setOptIn] = useState(initialOptIn);
  const [orderEmail, setOrderEmail] = useState(initialOrderEmail);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return; setBusy(true); setMessage('');
    try {
      const response = await fetch('/api/customer/profile', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ birthday: birthday || null, marketingOptIn: optIn, orderEmailNotifications: orderEmail }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error || 'Could not save preferences.');
      setMessage('Preferences saved. You can change or withdraw consent anytime.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not save preferences.'); }
    finally { setBusy(false); }
  }
  return <form onSubmit={save} className="mt-8 rounded-2xl border border-white/10 bg-white/5 p-5">
    <h2 className="text-xl font-semibold">Email & marketing preferences</h2>
    <p className="mt-1 text-sm text-white/60">Only email notifications are enabled currently. Marketing messages are optional and off by default.</p>
    <label className="mt-4 block text-sm">Birthday (optional)<input type="date" value={birthday} max={new Date().toISOString().slice(0,10)} onChange={e=>setBirthday(e.target.value)} className="mt-2 block rounded-xl border border-white/10 bg-black/20 p-3" /></label>
    <label className="mt-4 flex items-start gap-3 text-sm"><input type="checkbox" checked={orderEmail} onChange={e=>setOrderEmail(e.target.checked)} className="mt-1" /><span>Email me transactional updates when my linked order changes status. This is separate from marketing messages.</span></label>
    <label className="mt-4 flex items-start gap-3 text-sm"><input type="checkbox" checked={optIn} onChange={e=>setOptIn(e.target.checked)} className="mt-1" /><span>I agree to receive promotional offers by email from restaurants where I have ordered. I can withdraw consent at any time.</span></label>
    <button disabled={busy} className="mt-4 rounded-xl border border-white/20 px-4 py-2 text-sm disabled:opacity-50">{busy ? 'Saving…' : 'Save preferences'}</button>{message && <p role="status" className="mt-3 text-sm text-white/70">{message}</p>}
  </form>;
}
