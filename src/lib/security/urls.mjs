/** Validate outbound payment-provider URLs to prevent credential leakage and SSRF. */
export function assertProviderUrl(value, allowedDomain, fallback) {
  const candidate = value || fallback;
  let url;
  try { url = new URL(candidate); } catch { throw new Error('Payment provider URL is invalid'); }
  const hostname = url.hostname.toLowerCase();
  const domain = allowedDomain.toLowerCase();
  const hostAllowed = hostname === domain || hostname.endsWith(`.${domain}`);
  if (url.protocol !== 'https:' || !hostAllowed || url.username || url.password || url.search || url.hash) {
    throw new Error('Payment provider URL is not an approved HTTPS endpoint');
  }
  return url;
}

/** APP_BASE_URL must be a clean origin; production redirects must always use HTTPS. */
export function getAppBaseUrl(value, nodeEnv = process.env.NODE_ENV) {
  let url;
  try { url = new URL(value || ''); } catch { throw new Error('APP_BASE_URL is invalid'); }
  const localHttp = nodeEnv !== 'production' && url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname);
  if ((!localHttp && url.protocol !== 'https:') || url.username || url.password || url.search || url.hash || (url.pathname !== '/' && url.pathname !== '')) {
    throw new Error('APP_BASE_URL must be a clean HTTPS origin');
  }
  return url.origin;
}
