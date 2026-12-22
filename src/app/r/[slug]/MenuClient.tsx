'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import type { CSSProperties } from 'react';

type MenuOption = { id: string; name: string; price_minor?: number; price_delta_minor?: number };
type MenuItem = { id: string; name: string; description: string | null; image_url: string | null; price_minor: number; currency: string; variants?: MenuOption[]; addons?: MenuOption[] };
type Category = { id: string; name: string; sort_order: number; items: MenuItem[] };
type MenuData = { restaurant: { name: string; slug: string; logo_url: string | null; primary_color: string; currency: string }; table: { id: string; name: string; code: string }; categories: Category[] };
type CartLine = { item: MenuItem; quantity: number; variantId: string | null; addonIds: string[]; notes: string };
type OrderStatus = { order_id: string; state: string; payment_state: string; payment_method?: 'cash' | 'counter'; total_minor: number; currency: string; created_at?: string; items: Array<{ name: string; quantity: number }> };
type Offer = { title: string; description: string; code: string | null; ends_at: string | null; discount_type?: 'percent'|'fixed'; discount_value?: number };
type HistoryEntry = { order_id: string; total_minor: number; created_at: string; payment_method?: 'cash' | 'counter' };

function money(minor: number, currency = 'NPR') {
  return new Intl.NumberFormat('en-NP', { style: 'currency', currency, maximumFractionDigits: 2 }).format(minor / 100);
}

export default function MenuClient({ slug, token }: { slug: string; token: string }) {
  const [menu, setMenu] = useState<MenuData | null>(null);
  const [cart, setCart] = useState<Record<string, CartLine>>({});
  const [note, setNote] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'counter'>('cash');
  const [couponCode, setCouponCode] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [order, setOrder] = useState<{ order_id: string; total_minor: number; payment_method: 'cash' | 'counter' } | null>(null);
  const [tracking, setTracking] = useState<OrderStatus | null>(null);
  const [trackingError, setTrackingError] = useState('');
  const [notificationsEnabled, setNotificationsEnabled] = useState(false);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewSubmitted, setReviewSubmitted] = useState(false);
  const [reviewError, setReviewError] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);
  const previousState = useRef<string | null>(null);
  const lines = Object.values(cart);
  const lineUnitPrice = (line: CartLine) => Number(line.item.price_minor) + Number(line.item.variants?.find((v) => v.id === line.variantId)?.price_delta_minor ?? 0) + line.addonIds.reduce((sum, id) => sum + Number(line.item.addons?.find((a) => a.id === id)?.price_minor ?? 0), 0);
  const total = useMemo(() => lines.reduce((sum, line) => sum + lineUnitPrice(line) * line.quantity, 0), [lines]);

  useEffect(() => {
    if (!token) { setLoading(false); return; }
    try {
      const stored = localStorage.getItem(`sda-order-history:${slug}:${token}`);
      if (stored) {
        const parsed = JSON.parse(stored) as HistoryEntry[];
        if (Array.isArray(parsed)) setHistory(parsed.filter((row) => row && typeof row.order_id === 'string').slice(0, 10));
      }
    } catch { /* Ignore corrupt or unavailable local history. */ }
    fetch(`/api/public/offers?slug=${encodeURIComponent(slug)}&token=${encodeURIComponent(token)}`, { cache: 'no-store' })
      .then((response) => response.ok ? response.json() : null)
      .then((data) => { if (Array.isArray(data?.offers)) setOffers(data.offers as Offer[]); })
      .catch(() => undefined);
    let alive = true;
    fetch(`/api/public/menu?slug=${encodeURIComponent(slug)}&token=${encodeURIComponent(token)}`, { cache: 'no-store' })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Could not load menu.');
        if (alive) setMenu(data as MenuData);
      })
      .catch((reason: unknown) => { if (alive) setError(reason instanceof Error ? reason.message : 'Could not load menu.'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [slug, token]);

  useEffect(() => {
    if (!order?.order_id || !token) return;
    let alive = true;
    let inFlight = false;
    const refresh = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const query = new URLSearchParams({ slug, token, orderId: order.order_id });
        const response = await fetch(`/api/public/orders/status?${query}`, { cache: 'no-store' });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Could not refresh order status.');
        if (!alive) return;
        const next = data as OrderStatus;
        const prior = previousState.current;
        setTracking(next);
        setTrackingError('');
        if (prior && prior !== next.state && notificationsEnabled && 'Notification' in window && Notification.permission === 'granted') {
          new Notification('Smart Dine AI order update', { body: `Your order is now ${next.state}.` });
        }
        previousState.current = next.state;
      } catch (reason) {
        if (alive) setTrackingError(reason instanceof Error ? reason.message : 'Tracking temporarily unavailable.');
      } finally { inFlight = false; }
    };
    void refresh();
    const timer = window.setInterval(refresh, 5000);
    return () => { alive = false; window.clearInterval(timer); };
  }, [slug, token, order?.order_id, notificationsEnabled]);

  async function enableNotifications() {
    if (!('Notification' in window)) return;
    const permission = await Notification.requestPermission();
    setNotificationsEnabled(permission === 'granted');
  }

  function change(item: MenuItem, delta: number) {
    setCart((current) => {
      const next = { ...current };
      const quantity = (next[item.id]?.quantity ?? 0) + delta;
      if (quantity <= 0) delete next[item.id];
      else next[item.id] = next[item.id] ? { ...next[item.id], quantity } : { item, quantity, variantId: item.variants?.[0]?.id ?? null, addonIds: [], notes: '' };
      return next;
    });
  }

  async function placeOrder() {
    if (!menu || !lines.length || submitting) return;
    setSubmitting(true); setError('');
    const idempotencyKey = typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().replaceAll('-', '') : `${Date.now()}${Math.random().toString(36).slice(2)}`;
    try {
      const response = await fetch('/api/public/orders', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug, token, idempotencyKey, note, paymentMethod, couponCode: couponCode.trim() || null, items: lines.map(({ item, quantity, variantId, addonIds, notes }) => ({ menuItemId: item.id, quantity, variantId, addonIds, notes })) }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Order could not be placed.');
      const entry: HistoryEntry = { order_id: data.order_id, total_minor: data.total_minor, created_at: new Date().toISOString(), payment_method: paymentMethod };
      setOrder({ order_id: data.order_id, total_minor: data.total_minor, payment_method: paymentMethod });
      setCouponCode('');
      setHistory((current) => {
        const next = [entry, ...current.filter((row) => row.order_id !== entry.order_id)].slice(0, 10);
        try { localStorage.setItem(`sda-order-history:${slug}:${token}`, JSON.stringify(next)); } catch { /* Local history is optional. */ }
        return next;
      });
      setReviewSubmitted(false); setReviewComment(''); setReviewRating(5);
      setCart({});
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Order could not be placed.');
    } finally { setSubmitting(false); }
  }

  async function submitReview() {
    if (!order?.order_id || reviewBusy || reviewSubmitted) return;
    setReviewBusy(true); setReviewError('');
    try {
      const response = await fetch('/api/public/reviews', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug, token, orderId: order.order_id, rating: reviewRating, comment: reviewComment }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Review could not be submitted.');
      setReviewSubmitted(true);
    } catch (reason) { setReviewError(reason instanceof Error ? reason.message : 'Review could not be submitted.'); }
    finally { setReviewBusy(false); }
  }

  if (!token) return <main className="mx-auto max-w-xl px-6 py-24 text-center"><p className="gold text-xs tracking-[.3em]">SMART DINE AI</p><h1 className="mt-4 text-3xl font-black">Scan your table QR</h1><p className="muted mt-3">Please scan the QR code on your restaurant table to open the correct menu.</p></main>;
  if (loading) return <main className="mx-auto max-w-5xl px-5 py-20"><p className="muted">Loading menu…</p></main>;
  if (error && !menu) return <main className="mx-auto max-w-xl px-6 py-24 text-center"><h1 className="text-2xl font-bold">Menu unavailable</h1><p className="muted mt-3">{error}</p></main>;
  if (order) {
    const stages = ['placed', 'accepted', 'preparing', 'ready', 'served'];
    const current = tracking?.state ?? 'placed';
    const isCancelled = current === 'cancelled';
    const currentIndex = stages.indexOf(current);
    return <main className="mx-auto max-w-xl px-6 py-12">
      <div className="text-center"><p className="gold text-xs tracking-[.3em]">ORDER RECEIVED</p><h1 className="mt-4 text-3xl font-black">Thank you!</h1><p className="muted mt-3">Your order has been sent to the restaurant.</p></div>
      <section className="surface mt-8 p-6">
        <p className="muted text-xs">ORDER NUMBER</p><p className="mt-1 break-all font-mono text-sm">{order.order_id}</p>
        <div className="mt-5 flex items-center justify-between gap-3"><h2 className="text-xl font-bold">Order progress</h2><span className="rounded-full bg-white/10 px-3 py-1 text-sm capitalize">{current}</span></div>
        {isCancelled ? <p className="mt-4 rounded-xl bg-red-500/10 p-3 text-sm text-red-200">This order was cancelled. Please contact restaurant staff for assistance.</p> : <ol className="mt-5 grid grid-cols-5 gap-2">{stages.map((stage, index) => <li key={stage} className="text-center"><div className={`mx-auto h-3 w-3 rounded-full ${index <= currentIndex ? 'bg-emerald-400' : 'bg-white/20'}`} /><p className={`mt-2 text-[10px] capitalize sm:text-xs ${index <= currentIndex ? 'text-white' : 'muted'}`}>{stage}</p></li>)}</ol>}
        <div className="mt-6 border-t border-white/10 pt-4"><p className="muted text-xs">ITEMS</p>{(tracking?.items ?? []).map((item, index) => <p key={`${item.name}-${index}`} className="mt-2 flex justify-between gap-3 text-sm"><span>{item.quantity} × {item.name}</span></p>)}<p className="mt-4 text-xl font-bold">{money(tracking?.total_minor ?? order.total_minor, tracking?.currency ?? 'NPR')}</p><p className="muted mt-2 text-sm">Payment status: <span className="capitalize">{tracking?.payment_state ?? 'unpaid'}</span></p><p className="muted mt-1 text-sm">Payment method: <span className="font-medium text-white">{order.payment_method === 'counter' ? 'Pay at counter (eSewa / digital payment available there)' : 'Cash'}</span></p><p className="mt-2 text-xs text-amber-200">For eSewa or any digital payment, please visit the restaurant counter. No online payment is taken through this QR menu.</p></div>
        <div className="mt-5 flex flex-wrap items-center gap-3"><button onClick={enableNotifications} className="btn-outline">{notificationsEnabled ? 'Order alerts enabled' : 'Enable order alerts'}</button><button onClick={() => window.print()} className="btn-outline">Print / save receipt</button><button onClick={() => { setOrder(null); setTracking(null); previousState.current = null; }} className="btn-outline">Back to menu</button><span className="muted text-xs">Status refreshes automatically.</span></div>
        {trackingError && <p role="status" className="mt-3 text-xs text-amber-200">{trackingError}</p>}
        {current === 'served' && <div className="mt-6 border-t border-white/10 pt-5"><h3 className="text-lg font-bold">How was your experience?</h3>{reviewSubmitted ? <p className="mt-3 text-sm text-emerald-300">Thank you. Your feedback has been received.</p> : <><div className="mt-3 flex gap-2" aria-label="Rate your experience">{[1,2,3,4,5].map((value) => <button key={value} type="button" onClick={() => setReviewRating(value)} aria-label={`${value} star${value === 1 ? '' : 's'}`} aria-pressed={reviewRating === value} className={`text-2xl ${value <= reviewRating ? 'text-amber-300' : 'text-white/30'}`}>★</button>)}</div><textarea value={reviewComment} onChange={(event) => setReviewComment(event.target.value)} maxLength={500} rows={3} placeholder="Share a comment (optional)" className="mt-3 w-full rounded-xl border border-white/10 bg-black/20 p-3 text-sm text-white" /><button onClick={submitReview} disabled={reviewBusy} className="btn mt-3 disabled:opacity-60">{reviewBusy ? 'Submitting…' : 'Submit feedback'}</button>{reviewError && <p role="alert" className="mt-2 text-sm text-red-300">{reviewError}</p>}</>}</div>}
      </section>
    </main>;
  }

  return <main className="min-h-screen px-4 py-7 sm:px-6" style={{ ['--brand' as string]: menu?.restaurant.primary_color || '#D9B66F' } as CSSProperties}>
    <div className="mx-auto max-w-5xl">
      <header className="surface flex items-center justify-between gap-4 p-5">
        <div><p className="gold text-xs tracking-[.25em]">WELCOME TO</p><h1 className="mt-2 text-3xl font-black">{menu?.restaurant.name}</h1><p className="muted mt-1 text-sm">{menu?.table.name} · Table service</p><Link href={`/r/${slug}/reserve`} className="mt-3 inline-block text-sm text-amber-300 underline">Reserve a table</Link></div>
        {menu?.restaurant.logo_url && <img src={menu.restaurant.logo_url} alt="Restaurant logo" className="h-16 w-16 rounded-xl object-cover" />}
      </header>
      {offers.length > 0 && <section className="mt-5 grid gap-3 sm:grid-cols-2">{offers.map((offer, index) => <article key={`${offer.title}-${index}`} className="surface border border-amber-300/20 p-4"><p className="gold text-xs tracking-[.2em]">RESTAURANT OFFER</p><h2 className="mt-2 font-bold">{offer.title}</h2>{offer.discount_value ? <p className="mt-1 text-sm font-semibold">{offer.discount_type === 'fixed' ? `NPR ${(offer.discount_value/100).toFixed(2)} off` : `${offer.discount_value}% off`}</p> : null}{offer.description && <p className="muted mt-1 text-sm">{offer.description}</p>}{offer.code && <p className="mt-2 inline-block rounded-lg bg-white/10 px-3 py-1 font-mono text-sm">{offer.code}</p>}{offer.ends_at && <p className="muted mt-2 text-xs">Valid until {new Date(offer.ends_at).toLocaleDateString()}</p>}</article>)}</section>}
      {history.length > 0 && <section className="surface mt-5 p-4"><h2 className="font-bold">Recent orders on this device</h2><p className="muted mt-1 text-xs">Saved only in this browser for this table QR.</p><div className="mt-3 flex flex-wrap gap-2">{history.map((entry) => <button key={entry.order_id} onClick={() => { setOrder({ order_id: entry.order_id, total_minor: entry.total_minor, payment_method: entry.payment_method === 'counter' ? 'counter' : 'cash' }); setTracking(null); previousState.current = null; setReviewSubmitted(false); }} className="btn-outline text-xs">{entry.order_id.slice(0, 8)} · {money(entry.total_minor)}</button>)}</div></section>}
      <div className="mt-8 flex flex-wrap items-end justify-between gap-3"><div><p className="gold text-xs tracking-[.25em]">FRESHLY PREPARED</p><h2 className="mt-2 text-2xl font-bold">Explore our menu</h2></div><span className="muted text-sm">Prices in {menu?.restaurant.currency || 'NPR'}</span></div>
      {menu?.categories.map((category) => <section key={category.id} className="mt-8"><h3 className="mb-4 text-xl font-bold">{category.name}</h3><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{category.items.map((item) => <article key={item.id} className="surface overflow-hidden">
        {item.image_url && <img src={item.image_url} alt={item.name} loading="lazy" className="h-40 w-full object-cover" />}
        <div className="p-4"><h4 className="font-bold">{item.name}</h4>{item.description && <p className="muted mt-1 line-clamp-2 text-sm">{item.description}</p>}
          {item.variants?.length ? <label className="mt-3 block text-sm">Size / variant<select value={cart[item.id]?.variantId ?? item.variants[0].id} onChange={(e) => setCart((current) => ({ ...current, [item.id]: { ...(current[item.id] ?? { item, quantity: 1, addonIds: [], notes: '' }), item, variantId: e.target.value } }))} className="mt-1 w-full rounded-lg border border-white/10 bg-black/20 p-2 text-white">{item.variants.map((v) => <option key={v.id} value={v.id}>{v.name} ({Number(v.price_delta_minor ?? 0) >= 0 ? '+' : ''}{money(Number(v.price_delta_minor ?? 0), item.currency)})</option>)}</select></label> : null}
          {item.addons?.length ? <fieldset className="mt-3"><legend className="text-sm">Extras</legend>{item.addons.map((a) => <label key={a.id} className="mt-1 flex items-center gap-2 text-sm"><input type="checkbox" checked={cart[item.id]?.addonIds.includes(a.id) ?? false} onChange={(e) => setCart((current) => { const line = current[item.id] ?? { item, quantity: 1, variantId: item.variants?.[0]?.id ?? null, addonIds: [], notes: '' }; return { ...current, [item.id]: { ...line, addonIds: e.target.checked ? [...line.addonIds, a.id] : line.addonIds.filter((id) => id !== a.id) } }; })} />{a.name} (+{money(Number(a.price_minor ?? 0), item.currency)})</label>)}</fieldset> : null}
          <div className="mt-4 flex items-center justify-between gap-3"><span className="gold font-bold">{money(Number(item.price_minor), item.currency)} base</span>{cart[item.id] ? <div className="flex items-center gap-3"><button aria-label={`Remove one ${item.name}`} onClick={() => change(item, -1)} className="btn-outline">−</button><span>{cart[item.id].quantity}</span><button aria-label={`Add one ${item.name}`} onClick={() => change(item, 1)} className="btn-outline">+</button></div> : <button className="btn" onClick={() => change(item, 1)}>Add</button>}</div></div>
      </article>)}</div>{!category.items.length && <p className="muted text-sm">No available items in this category.</p>}</section>)}
      <section className="surface mt-10 p-5 sm:p-6"><div className="flex items-center justify-between"><h3 className="text-xl font-bold">Your order</h3><span className="muted text-sm">{lines.reduce((n, line) => n + line.quantity, 0)} items</span></div>
        {!lines.length ? <p className="muted mt-4 text-sm">Add items from the menu to get started.</p> : <><div className="mt-4 space-y-3">{lines.map((line) => <div key={line.item.id} className="flex justify-between gap-4 text-sm"><span>{line.quantity} × {line.item.name}{line.variantId ? ` · ${line.item.variants?.find((v) => v.id === line.variantId)?.name ?? ''}` : ''}{line.addonIds.length ? ` · ${line.addonIds.map((id) => line.item.addons?.find((a) => a.id === id)?.name).filter(Boolean).join(', ')}` : ''}</span><span>{money(lineUnitPrice(line) * line.quantity, line.item.currency)}</span></div>)}</div><label className="mt-5 block text-sm"><span className="muted">Promo code (optional)</span><input value={couponCode} onChange={(event) => setCouponCode(event.target.value.toUpperCase().slice(0,24))} maxLength={24} className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 p-3 text-white" placeholder="Enter coupon code" /></label><label className="mt-5 block text-sm"><span className="muted">Special instructions (optional)</span><textarea value={note} onChange={(event) => setNote(event.target.value)} maxLength={500} rows={2} className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 p-3 text-white outline-none" placeholder="Any allergies or preparation requests?" /></label><fieldset className="mt-5"><legend className="text-sm font-semibold">Payment option</legend><div className="mt-2 grid gap-2 sm:grid-cols-2"><label className={`cursor-pointer rounded-xl border p-3 ${paymentMethod === 'cash' ? 'border-amber-300 bg-amber-300/10' : 'border-white/10'}`}><input type="radio" name="paymentMethod" value="cash" checked={paymentMethod === 'cash'} onChange={() => setPaymentMethod('cash')} className="mr-2 accent-amber-300" />Cash</label><label className={`cursor-pointer rounded-xl border p-3 ${paymentMethod === 'counter' ? 'border-amber-300 bg-amber-300/10' : 'border-white/10'}`}><input type="radio" name="paymentMethod" value="counter" checked={paymentMethod === 'counter'} onChange={() => setPaymentMethod('counter')} className="mr-2 accent-amber-300" />Pay at counter</label></div><p className="muted mt-2 text-xs">Choose Cash to pay in cash. Choose Pay at counter for eSewa or any other digital payment; complete it directly with restaurant staff at the counter.</p></fieldset><div className="mt-5 flex items-center justify-between border-t border-white/10 pt-4"><span className="muted">Total</span><strong className="text-xl">{money(total)}</strong></div><button onClick={placeOrder} disabled={submitting} className="btn mt-5 w-full disabled:cursor-not-allowed disabled:opacity-60">{submitting ? 'Placing order…' : 'Place order'}</button></>}
        {error && <p role="alert" className="mt-4 text-sm text-red-300">{error}</p>}
      </section>
      <p className="muted py-8 text-center text-xs">Powered by Smart Dine AI</p>
    </div>
  </main>;
}
