import Link from 'next/link';
const cards = [
 ['01','Customer ordering','Branded QR menu, cart, live order status and service requests.','/r/demo'],
 ['02','Kitchen workspace','Live ticket queue, preparation timers and order status controls.','/kitchen'],
 ['03','Staff workspace','Table service, requests, bills and assigned permissions.','/staff'],
 ['04','Manager control','Restaurant setup, menu, staff permissions, reports and security.','/manager'],
 ['05','Owner control center','Today’s revenue, orders, payment preferences and business overview.','/owner'],
];
export default function Home() {
 return <main className="min-h-screen px-5 py-8 md:px-12">
  <nav className="mx-auto flex max-w-7xl items-center justify-between"><div className="text-xl font-black tracking-widest">SMART DINE <span className="gold">AI</span></div><Link className="btn-outline text-sm" href="/setup">Set up restaurant ↗</Link></nav>
  <section className="mx-auto grid max-w-7xl gap-12 py-24 md:grid-cols-[1.15fr_.85fr] md:items-center">
   <div><p className="gold mb-5 text-xs font-bold tracking-[.35em]">THE RESTAURANT OPERATING SYSTEM</p><h1 className="max-w-3xl text-5xl font-black leading-[1.04] md:text-7xl">Every table.<br/><span className="gold">One smart</span> system.</h1><p className="muted mt-7 max-w-xl text-lg leading-8">A secure, beautifully branded ordering and operations platform built for restaurants of every size.</p><div className="mt-9 flex flex-wrap gap-3"><Link className="btn" href="/setup">Create your restaurant</Link><a className="btn-outline" href="#workspaces">Explore workspaces</a></div></div>
   <div className="surface p-6 md:p-8"><div className="mb-5 flex items-center justify-between"><span className="text-sm font-semibold">LIVE OPERATIONS PREVIEW</span><span className="gold text-xs">● SYSTEM READY</span></div><div className="grid grid-cols-2 gap-3">{[['Orders today','128'],['Active tables','18 / 24'],['Avg. prep time','12 min'],['Service requests','03']].map(([a,b])=><div className="surface p-4" key={a}><p className="muted text-xs">{a}</p><p className="mt-2 text-2xl font-bold">{b}</p></div>)}</div><div className="surface mt-3 p-4"><div className="flex justify-between text-sm"><span>Kitchen queue</span><span className="gold">Live preview</span></div><div className="mt-4 space-y-3">{['Table 04 · Chicken momo × 2','Table 09 · Veg thali × 1','Table 12 · Iced latte × 3'].map((x,i)=><div className="flex items-center justify-between border-b border-white/10 pb-3 text-sm" key={x}><span>{x}</span><span className="muted">{['New','Preparing','Ready'][i]}</span></div>)}</div></div></div>
  </section>
  <section id="workspaces" className="mx-auto max-w-7xl pb-24"><p className="gold text-xs font-bold tracking-[.3em]">FIVE CONNECTED EXPERIENCES</p><h2 className="mt-3 text-3xl font-bold">One platform, separate access.</h2><div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{cards.map(([n,t,d,u])=><Link href={u} key={n} className="surface group p-6 transition hover:-translate-y-1 hover:border-yellow-300/40"><p className="gold text-sm">{n}</p><h3 className="mt-6 text-xl font-bold">{t}</h3><p className="muted mt-3 text-sm leading-6">{d}</p><p className="gold mt-7 text-sm">Open workspace ↗</p></Link>)}</div></section>
  <footer className="muted mx-auto max-w-7xl border-t border-white/10 py-8 text-xs">© {new Date().getFullYear()} SMART DINE AI · Secure multi-restaurant platform foundation</footer>
 </main>;
}
