import { NextRequest } from 'next/server';
import { requireMembership } from '@/lib/authz';
import { readJsonBody } from '@/lib/security/request-body.mjs';

export const dynamic = 'force-dynamic';

const money = (minor: number) => `NPR ${(minor / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

type Insights = {
  sales_trend?: { recent_7d_revenue_minor?: number; previous_7d_revenue_minor?: number; recent_7d_paid_orders?: number; revenue_direction?: string };
  product_demand_forecast?: { item_name: string; expected_units_next_7_days: number; trend: string }[];
  peak_order_hours?: { hour: number; paid_orders: number }[];
  purchase_suggestions?: { name: string; unit: string; quantity_on_hand: number; reorder_level: number; suggested_minimum_restock: number }[];
  recommendations?: { priority: string; title: string; detail: string }[];
};
type Analytics = {
  summary?: { paid_revenue_minor?: number; paid_order_count?: number; average_order_value_minor?: number; recorded_expenses_paisa?: number; revenue_minus_recorded_expenses_minor?: number };
  top_products?: { item_name: string; units_sold: number; sales_minor: number }[];
  low_stock?: { name: string; unit: string; quantity_on_hand: number; reorder_level: number }[];
};

export async function POST(request: NextRequest) {
  try {
    const { supabase, membership } = await requireMembership();
    if (!['owner', 'manager'].includes(membership.role)) {
      return Response.json({ error: 'Forbidden' }, { status: 403, headers: { 'Cache-Control': 'no-store' } });
    }
    const parsed = await readJsonBody(request, 4_096);
    if (!parsed.ok) return Response.json({ error: parsed.reason === 'too_large' ? 'Request too large' : 'Invalid JSON body' }, { status: parsed.reason === 'too_large' ? 413 : 400, headers: { 'Cache-Control': 'no-store' } });
    const body = (parsed.value ?? {}) as { question?: unknown; days?: unknown };
    const question = typeof body.question === 'string' ? body.question.trim().replace(/\s+/g, ' ') : '';
    if (question.length < 2 || question.length > 300) {
      return Response.json({ error: 'Question must be between 2 and 300 characters.' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
    }
    const rawDays = Number(body.days ?? 30);
    const days = [7, 30, 90].includes(rawDays) ? rawDays : 30;
    const [analyticsResult, insightsResult] = await Promise.all([
      supabase.rpc('get_business_intelligence', { p_restaurant_id: membership.restaurant_id, p_days: days }),
      supabase.rpc('get_ai_restaurant_insights', { p_restaurant_id: membership.restaurant_id, p_days: days }),
    ]);
    if (analyticsResult.error || insightsResult.error) {
      return Response.json({ error: 'Business data is temporarily unavailable. Check that migrations 0007 and 0024 are applied.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }
    const analytics = (analyticsResult.data ?? {}) as Analytics;
    const insights = (insightsResult.data ?? {}) as Insights;
    const q = question.toLowerCase();
    let answer: string;
    let source: string;

    if (/\b(stock|inventory|ingredient|restock|purchase|saman)\b/.test(q)) {
      const low = analytics.low_stock ?? [];
      const suggestions = insights.purchase_suggestions ?? [];
      answer = low.length
        ? `There are ${low.length} ingredient(s) at or below their reorder level: ${low.slice(0, 8).map((x) => `${x.name} (${x.quantity_on_hand} ${x.unit}, reorder at ${x.reorder_level})`).join('; ')}. ${suggestions.length} restock suggestion(s) are available. Review quantities and supplier pack sizes before purchasing.`
        : `No active inventory items are currently at or below their reorder level. ${suggestions.length} usage-based restock suggestion(s) may still need review.`;
      source = 'Current inventory and recipe-based usage estimates';
    } else if (/\b(top|best|popular|selling|sell|food|item|product|bikri)\b/.test(q)) {
      const products = analytics.top_products ?? [];
      answer = products.length
        ? `Top recorded products over the last ${days} days: ${products.slice(0, 5).map((x, i) => `${i + 1}. ${x.item_name} — ${x.units_sold} units, ${money(x.sales_minor)}`).join('; ')}.`
        : `There are no paid product sales recorded in the last ${days} days.`;
      source = 'Paid order item snapshots';
    } else if (/\b(peak|busy|hour|time|rush)\b/.test(q)) {
      const hours = insights.peak_order_hours ?? [];
      answer = hours.length
        ? `Your busiest recorded hours are ${hours.map((x) => `${String(x.hour).padStart(2, '0')}:00–${String((x.hour + 1) % 24).padStart(2, '0')}:00 (${x.paid_orders} paid orders)`).join(', ')}. These are historical patterns, not guaranteed future traffic.`
        : 'There is not enough paid-order history to identify busy hours yet.';
      source = 'Paid orders grouped by restaurant local hour';
    } else if (/\b(recommend|suggest|improve|advice|what should|ke gar|kasari)\b/.test(q)) {
      const recommendations = insights.recommendations ?? [];
      answer = recommendations.length
        ? recommendations.map((x) => `${x.title}: ${x.detail}`).join(' ')
        : 'No recommendations are available yet. Record paid orders, keep recipes configured and maintain accurate inventory counts.';
      source = 'Explainable business rules using paid sales and configured recipes';
    } else if (/\b(order|orders|count|number)\b/.test(q) && !/revenue|sales|income/.test(q)) {
      const summary = analytics.summary ?? {};
      answer = `There are ${summary.paid_order_count ?? 0} paid, non-cancelled orders in the last ${days} days. Average paid order value is ${money(summary.average_order_value_minor ?? 0)}.`;
      source = 'Paid, non-cancelled order records';
    } else {
      const summary = analytics.summary ?? {};
      const trend = insights.sales_trend;
      answer = `Business summary for the last ${days} days: ${summary.paid_order_count ?? 0} paid orders and ${money(summary.paid_revenue_minor ?? 0)} paid revenue. Average order value: ${money(summary.average_order_value_minor ?? 0)}. Recorded expenses: ${money(summary.recorded_expenses_paisa ?? 0)}. Recent 7-day revenue is ${trend?.revenue_direction ?? 'not available'} compared with the previous 7 days. “Revenue less expenses” is not net profit; food cost, taxes and unrecorded costs may be excluded.`;
      source = 'Paid-order analytics and recorded expenses';
    }
    return Response.json({ answer, source, period_days: days, generated_at: new Date().toISOString(), assistant_type: 'rule-based business assistant' }, {
      headers: { 'Cache-Control': 'private, no-store, max-age=0' },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Request failed';
    const status = message === 'UNAUTHENTICATED' ? 401 : message === 'FORBIDDEN' ? 403 : 400;
    return Response.json({ error: status === 401 ? 'Sign in required' : status === 403 ? 'Forbidden' : 'Select a single active restaurant membership' }, { status, headers: { 'Cache-Control': 'no-store' } });
  }
}
