import { NextRequest, NextResponse } from 'next/server';
import { requireMembership } from '@/lib/authz';

export const dynamic = 'force-dynamic';
const allowed = new Set(['sales', 'products', 'inventory', 'wastage', 'expenses']);
const csvCell = (value: unknown) => {
  const raw = value === null || value === undefined ? '' : String(value);
  return `"${raw.replaceAll('"', '""')}"`;
};

export async function GET(request: NextRequest) {
  try {
    const { supabase, membership } = await requireMembership();
    if (!['owner', 'manager'].includes(membership.role)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403, headers: { 'Cache-Control': 'no-store' } });
    }
    const type = request.nextUrl.searchParams.get('type') ?? 'sales';
    const days = Number(request.nextUrl.searchParams.get('days') ?? 30);
    if (!allowed.has(type) || ![7, 30, 90].includes(days)) {
      return NextResponse.json({ error: 'Invalid report selection' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
    }
    const { data, error } = await supabase.rpc('get_restaurant_report', {
      p_restaurant_id: membership.restaurant_id, p_report_type: type, p_days: days,
    });
    if (error) {
      const forbidden = /forbidden/i.test(error.message);
      return NextResponse.json({ error: forbidden ? 'Forbidden' : 'Report temporarily unavailable. Apply database migration 0023.' }, {
        status: forbidden ? 403 : 503, headers: { 'Cache-Control': 'no-store' },
      });
    }
    const rows = Array.isArray(data?.rows) ? data.rows as Record<string, unknown>[] : [];
    const headers = rows.length ? Object.keys(rows[0]) : ['message'];
    const lines = [headers.map(csvCell).join(','), ...rows.map((row) => headers.map((key) => csvCell(row[key])).join(','))];
    if (!rows.length) lines.push(csvCell('No records for selected period'));
    const filename = `smart-dine-${type}-${days}d-${new Date().toISOString().slice(0, 10)}.csv`;
    return new NextResponse(`\uFEFF${lines.join('\r\n')}`, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'private, no-store, max-age=0',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Request failed';
    const status = message === 'UNAUTHENTICATED' ? 401 : message === 'FORBIDDEN' ? 403 : 400;
    return NextResponse.json({ error: status === 401 ? 'Sign in required' : status === 403 ? 'Forbidden' : 'Select a single active restaurant membership' }, {
      status, headers: { 'Cache-Control': 'no-store' },
    });
  }
}
