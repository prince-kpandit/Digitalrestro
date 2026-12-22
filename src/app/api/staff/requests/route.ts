import { NextResponse } from 'next/server';
import { requireMembership } from '@/lib/authz';

export async function GET() {
  try {
    const { supabase, membership } = await requireMembership();
    if (!['owner', 'manager', 'staff', 'kitchen'].includes(membership.role))
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    const { data, error } = await supabase.from('service_requests')
      .select('id,table_id,request_type,note,status,created_at,restaurant_tables:table_id(display_name,table_code)')
      .eq('restaurant_id', membership.restaurant_id)
      .in('status', ['open', 'claimed']).order('created_at', { ascending: true });
    if (error) return NextResponse.json({ error: 'Could not load requests' }, { status: 500 });
    return NextResponse.json({ requests: data ?? [] });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Request failed';
    return NextResponse.json({ error: message }, { status: message === 'UNAUTHENTICATED' ? 401 : 400 });
  }
}
