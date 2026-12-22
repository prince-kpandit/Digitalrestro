'use client';

import { FormEvent, useState } from 'react';

type Reply = { answer: string; source: string; period_days: number; assistant_type: string };
const prompts = ['Give me a business summary', 'Which food items are selling best?', 'Which ingredients need restocking?', 'What are my busiest hours?', 'How can I improve the business?'];

export default function RestaurantAssistant({ days }: { days: number }) {
  const [question, setQuestion] = useState('');
  const [reply, setReply] = useState<Reply | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function ask(event?: FormEvent, preset?: string) {
    event?.preventDefault();
    const text = (preset ?? question).trim();
    if (!text || loading) return;
    setLoading(true); setError(''); setReply(null);
    try {
      const response = await fetch('/api/manager/assistant', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, cache: 'no-store',
        body: JSON.stringify({ question: text, days }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || 'Assistant request failed');
      setReply(payload as Reply);
      setQuestion(text);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Assistant request failed');
    } finally { setLoading(false); }
  }

  return <section className="mt-6 rounded-2xl border border-cyan-400/20 bg-cyan-400/5 p-5">
    <div><p className="text-xs font-semibold uppercase tracking-wider text-cyan-300">Restaurant business assistant</p><h3 className="mt-1 text-xl font-semibold">Ask about your restaurant</h3><p className="mt-1 text-xs opacity-60">Answers are generated from this restaurant’s recorded data. No external AI provider is connected.</p></div>
    <div className="mt-4 flex flex-wrap gap-2">{prompts.map((prompt) => <button key={prompt} type="button" onClick={() => ask(undefined, prompt)} disabled={loading} className="rounded-full border border-white/15 px-3 py-2 text-xs hover:bg-white/10 disabled:opacity-50">{prompt}</button>)}</div>
    <form onSubmit={ask} className="mt-4 flex flex-col gap-2 sm:flex-row">
      <label htmlFor="restaurant-question" className="sr-only">Ask a business question</label>
      <input id="restaurant-question" value={question} onChange={(event) => setQuestion(event.target.value)} maxLength={300} placeholder="e.g. Which ingredients should I restock?" className="min-w-0 flex-1 rounded-xl border border-white/15 bg-neutral-950 px-4 py-3 text-sm" />
      <button type="submit" disabled={loading || question.trim().length < 2} className="rounded-xl bg-cyan-300 px-5 py-3 text-sm font-semibold text-neutral-950 disabled:opacity-50">{loading ? 'Thinking…' : 'Ask assistant'}</button>
    </form>
    {error && <p role="alert" className="mt-3 text-sm text-amber-300">{error}</p>}
    {reply && <div className="mt-4 rounded-xl border border-white/10 bg-black/20 p-4"><p className="whitespace-pre-wrap text-sm leading-6">{reply.answer}</p><p className="mt-3 text-xs opacity-50">Source: {reply.source} · {reply.assistant_type} · Last {reply.period_days} days</p></div>}
  </section>;
}
