'use client';
import { FormEvent, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
export default function CustomerSignInPage() {
  const [email, setEmail] = useState(''); const [message, setMessage] = useState(''); const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) { event.preventDefault(); if (busy) return; setBusy(true); setMessage('');
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: `${window.location.origin}/auth/callback?next=/customer` } });
    setMessage(error ? 'Could not send sign-in link. Please check the email and try again.' : 'Check your email for a secure sign-in link.'); setBusy(false);
  }
  return <main className="mx-auto flex min-h-screen max-w-md items-center p-6 text-white"><form onSubmit={submit} className="w-full rounded-2xl border border-white/10 bg-white/5 p-6"><p className="text-xs uppercase tracking-widest text-cyan-300">Smart Dine AI</p><h1 className="mt-2 text-2xl font-bold">Customer sign in</h1><p className="mt-2 text-sm text-white/60">We’ll email you a one-time secure sign-in link.</p><label className="mt-5 block text-sm" htmlFor="customer-email">Email address</label><input id="customer-email" type="email" required maxLength={254} value={email} onChange={e=>setEmail(e.target.value)} className="mt-2 w-full rounded-xl border border-white/15 bg-neutral-950 px-4 py-3"/><button disabled={busy} className="mt-4 w-full rounded-xl bg-cyan-300 px-4 py-3 font-semibold text-neutral-950 disabled:opacity-50">{busy?'Sending…':'Send sign-in link'}</button>{message&&<p role="status" className="mt-4 text-sm text-cyan-200">{message}</p>}</form></main>;
}
