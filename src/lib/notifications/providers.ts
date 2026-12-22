import 'server-only';

export async function sendNotification(channel: 'email', to: string, subject: string, body: string) {
  if (channel !== 'email') throw new Error('Only email notifications are enabled in this release');
  const key = process.env.RESEND_API_KEY;
  const from = process.env.NOTIFICATION_FROM_EMAIL;
  if (!key || !from) throw new Error('Email provider is not configured');
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: [to], subject, text: body }), signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw new Error(`Email provider returned ${response.status}`);
}
