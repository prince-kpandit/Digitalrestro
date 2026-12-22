import MenuClient from './MenuClient';

export default async function RestaurantPage({ params, searchParams }: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ token?: string }>;
}) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  return <MenuClient slug={slug} token={query.token ?? ''} />;
}
