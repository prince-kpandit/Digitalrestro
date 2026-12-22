import { timingSafeEqual } from 'node:crypto';
import { createAdminClient } from '@/lib/supabase/admin';
import { sendNotification } from '@/lib/notifications/providers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'no-store' };
function authorized(request: Request) {
  const secret = process.env.CRON_SECRET ?? '';
  if (Buffer.byteLength(secret, 'utf8') < 32) return false;
  const authorization = request.headers.get('authorization') ?? '';
  const match = /^Bearer ([\x20-\x7E]+)$/i.exec(authorization);
  if (!match) return false;
  const expected = Buffer.from(secret, 'utf8');
  const supplied = Buffer.from(match[1], 'utf8');
  if (supplied.length !== expected.length) return false;
  return timingSafeEqual(supplied, expected);
}

type DeliveryTarget = { channel: 'email'; to: string; recipientKind: 'customer' | 'restaurant' };

export async function POST(request: Request) {
  if (!authorized(request)) return Response.json({ error: 'Unauthorized' }, { status: 401, headers });
  const admin = createAdminClient();
  const { error: reportError } = await admin.rpc('enqueue_daily_notification_reports');
  if (reportError) return Response.json({ error: 'Could not enqueue daily reports' }, { status: 503, headers });
  const { error: campaignError } = await admin.rpc('enqueue_marketing_campaign_notifications', { p_limit: 500 });
  if (campaignError) return Response.json({ error: 'Could not enqueue marketing campaigns' }, { status: 503, headers });
  const { data: claimed, error: claimError } = await admin.rpc('claim_notification_jobs', { p_limit: 30 });
  if (claimError) return Response.json({ error: 'Could not claim notification jobs' }, { status: 503, headers });

  let sent = 0, retried = 0, permanentlyFailed = 0;
  for (const job of claimed ?? []) {
    try {
      const { data: settings, error: settingsError } = await admin.from('restaurant_notification_settings')
        .select('*').eq('restaurant_id', job.restaurant_id).maybeSingle();
      if (settingsError) throw new Error('Notification settings lookup failed');
      const p = job.payload ?? {};
      let title = 'Smart Dine AI: Order update';
      let message = `Order ${String(p.order_id ?? '').slice(0, 8)} changed status to ${p.order_state}. Open the restaurant dashboard for details.`;
      if (job.event_type === 'low_stock') {
        title = 'Smart Dine AI: Low stock alert';
        message = `An inventory item is at or below its reorder level. Item ID: ${p.inventory_item_id}. Quantity: ${p.quantity}; reorder level: ${p.reorder_level}. Please review your inventory dashboard.`;
      } else if (job.event_type === 'daily_report') {
        title = 'Smart Dine AI: Daily operations summary';
        const reportDate = typeof p.report_date === 'string' ? p.report_date : '';
        const { data: digest, error: digestError } = await admin.rpc('get_daily_operational_digest', {
          p_restaurant_id: job.restaurant_id, p_report_date: reportDate,
        });
        if (digestError || !digest) throw new Error('Daily operational summary unavailable');
        const orders = digest.orders ?? {};
        const inventory = digest.inventory ?? {};
        const reservations = digest.reservations ?? {};
        const npr = (minor: unknown) => `NPR ${(Number(minor ?? 0) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
        message = [
          `Daily operations summary: ${reportDate} (${String(digest.timezone ?? '')})`,
          `Paid revenue: ${npr(orders.paid_revenue_minor)} (paid orders: ${Number(orders.paid_orders ?? 0)})`,
          `Cash: ${npr(orders.cash_revenue_minor)} | Pay at Counter: ${npr(orders.counter_revenue_minor)}`,
          `Unpaid orders: ${Number(orders.unpaid_orders ?? 0)} | Cancelled orders: ${Number(orders.cancelled_orders ?? 0)}`,
          `Open low-stock alerts: ${Number(inventory.open_low_stock_alerts ?? 0)}`,
          `Reservations: ${Number(reservations.reservations ?? 0)} (confirmed: ${Number(reservations.confirmed_reservations ?? 0)})`,
          'Only staff-confirmed payments are included in revenue. Review the manager dashboard for details.',
        ].join('\n');
      } else if (job.event_type === 'marketing_campaign') {
        title = 'A special offer from your restaurant';
        message = `You may be eligible for offer ${String(p.offer_code ?? '')}. Open the restaurant menu to view the offer details.`;
      } else if (job.event_type === 'reservation_status') {
        title = 'Your table reservation update';
        message = `Your reservation status is ${String(p.reservation_status ?? 'updated')}. Please contact the restaurant if you need assistance.`;
      }

      const targets: DeliveryTarget[] = [];
      // Customer transactional email requires explicit preference and a verified auth email.
      if (job.event_type === 'order_status' && typeof p.customer_id === 'string') {
        const { data: profile, error: profileError } = await admin.from('customer_profiles')
          .select('order_email_notifications').eq('user_id', p.customer_id).maybeSingle();
        if (profileError) throw new Error('Customer notification preference lookup failed');
        if (profile?.order_email_notifications === true) {
          const { data: authData, error: authError } = await admin.auth.admin.getUserById(p.customer_id);
          if (authError) throw new Error('Customer email lookup failed');
          if (authData.user?.email && authData.user.email_confirmed_at) {
            targets.push({ channel: 'email', to: authData.user.email, recipientKind: 'customer' });
          }
        }
      }
      // Reservation email is transactional and goes only to the email address supplied with that booking.
      if (job.event_type === 'reservation_status' && typeof p.reservation_id === 'string') {
        const { data: reservation, error: reservationError } = await admin.from('table_reservations')
          .select('customer_email,customer_name,starts_at,confirmation_code').eq('id', p.reservation_id).eq('restaurant_id', job.restaurant_id).maybeSingle();
        if (reservationError) throw new Error('Reservation email lookup failed');
        if (reservation?.customer_email) targets.push({ channel: 'email', to: reservation.customer_email, recipientKind: 'customer' });
        if (reservation) message = `Hello ${reservation.customer_name}, your table reservation (${reservation.confirmation_code}) is ${String(p.reservation_status ?? 'updated')}. Requested time: ${new Date(reservation.starts_at).toLocaleString()}. Please contact the restaurant if you need assistance.`;
      }
      // Campaign email is marketing and therefore requires the separate marketing opt-in.
      if (job.event_type === 'marketing_campaign' && typeof p.customer_id === 'string') {
        const { data: profile, error: profileError } = await admin.from('customer_profiles')
          .select('marketing_opt_in').eq('user_id', p.customer_id).maybeSingle();
        if (profileError) throw new Error('Marketing consent lookup failed');
        if (profile?.marketing_opt_in === true) {
          const { data: authData, error: authError } = await admin.auth.admin.getUserById(p.customer_id);
          if (authError) throw new Error('Customer email lookup failed');
          if (authData.user?.email && authData.user.email_confirmed_at) {
            targets.push({ channel: 'email', to: authData.user.email, recipientKind: 'customer' });
          }
        }
      }

      if (settings) {
        if (settings.email_enabled) for (const to of settings.email_recipients ?? []) targets.push({ channel: 'email', to, recipientKind: 'restaurant' });
        if (job.event_type === 'daily_report' && !settings.daily_report_enabled) {
          for (let i = targets.length - 1; i >= 0; i--) if (targets[i].recipientKind === 'restaurant') targets.splice(i, 1);
        }
      }
      if (!targets.length) throw new Error('No opted-in customer or enabled restaurant recipients');

      const results = await Promise.allSettled(targets.map(t => sendNotification(t.channel, t.to, title, message)));
      const auditRows = results.map((result, index) => ({
        restaurant_id: job.restaurant_id,
        outbox_id: job.id,
        channel: targets[index].channel,
        recipient_kind: targets[index].recipientKind,
        status: result.status === 'fulfilled' ? 'sent' : 'failed',
        error_code: result.status === 'rejected' ? 'provider_delivery_failed' : null,
      }));
      const { error: auditError } = await admin.from('notification_delivery_attempts').insert(auditRows);
      // Do not retry an already delivered message solely because the audit insert failed.
      // The outbox row retains a concise warning for operator review.
      const auditWarning = auditError ? 'delivery audit write failed' : null;
      const failures = results.filter(r => r.status === 'rejected');
      if (failures.length === results.length) throw new Error('All configured notification deliveries failed');
      // Partial success is terminal to avoid sending duplicate messages to successful recipients.
      const { error: updateError } = await admin.from('notification_outbox').update({ status: 'sent', sent_at: new Date().toISOString(), locked_at: null, last_error: failures.length ? `${failures.length} delivery(ies) failed` : auditWarning }).eq('id', job.id);
      if (updateError) throw new Error('Could not finalize notification job');
      sent++;
    } catch (error) {
      const attempts = Number(job.attempts ?? 1);
      const final = attempts >= 6;
      const delayMinutes = Math.min(60, 2 ** attempts);
      await admin.from('notification_outbox').update({
        status: final ? 'failed' : 'pending', locked_at: null,
        available_at: new Date(Date.now() + delayMinutes * 60_000).toISOString(),
        last_error: (error instanceof Error ? error.message : 'Delivery failed').slice(0, 500),
      }).eq('id', job.id);
      if (final) permanentlyFailed++; else retried++;
    }
  }
  return Response.json({ claimed: claimed?.length ?? 0, sent, retried, permanentlyFailed }, { headers });
}
