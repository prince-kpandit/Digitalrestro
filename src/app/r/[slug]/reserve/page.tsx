import ReservationForm from './reservation-form';
export default async function ReservePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <ReservationForm slug={slug} />;
}
