import Link from 'next/link';
import ReservationsDashboard from './ui';
export const dynamic='force-dynamic';
export default function ReservationsPage(){return <main className="min-h-screen p-6 text-white"><div className="mx-auto max-w-6xl"><Link href="/owner" className="text-sm text-amber-300">← Owner dashboard</Link><h1 className="mt-6 text-3xl font-black">Table reservations</h1><p className="mt-2 text-sm text-white/60">Review requests and confirm, reject or close bookings.</p><ReservationsDashboard/></div></main>}
