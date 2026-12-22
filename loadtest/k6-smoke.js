import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter, Rate, Trend } from 'k6/metrics';

const failures = new Rate('request_failures');
const healthLatency = new Trend('health_latency', true);
const requests = new Counter('requests_total');
const baseUrl = (__ENV.TARGET_URL || '').replace(/\/$/, '');
const dependencyToken = __ENV.HEALTHCHECK_TOKEN || '';

export const options = {
  scenarios: {
    ramp: {
      executor: 'ramping-vus',
      startVUs: Number(__ENV.START_VUS || 1),
      stages: [
        { duration: __ENV.RAMP_DURATION || '30s', target: Number(__ENV.TARGET_VUS || 10) },
        { duration: __ENV.HOLD_DURATION || '60s', target: Number(__ENV.TARGET_VUS || 10) },
        { duration: '15s', target: 0 },
      ],
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.02'],
    http_req_duration: ['p(95)<1000', 'p(99)<2000'],
    request_failures: ['rate<0.02'],
  },
  discardResponseBodies: true,
};

export function setup() {
  if (!baseUrl || !/^https:\/\//.test(baseUrl)) throw new Error('TARGET_URL must be an HTTPS staging URL');
  if (__ENV.ALLOW_LOAD_TEST !== 'true') throw new Error('Set ALLOW_LOAD_TEST=true only after confirming the target is an owned staging environment');
  const allowed = (__ENV.LOAD_TEST_ALLOWED_HOSTS || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
  const host = new URL(baseUrl).hostname.toLowerCase();
  if (!allowed.includes(host)) throw new Error('TARGET_URL hostname is not in LOAD_TEST_ALLOWED_HOSTS');
  return { baseUrl };
}

export default function (data) {
  const response = http.get(`${data.baseUrl}/api/health`, { tags: { endpoint: 'liveness' } });
  requests.add(1);
  healthLatency.add(response.timings.duration);
  const ok = check(response, { 'liveness returns 200': (r) => r.status === 200 });
  failures.add(!ok);

  if (dependencyToken && __ITER % 5 === 0) {
    const dep = http.get(`${data.baseUrl}/api/health/dependencies`, {
      headers: { Authorization: `Bearer ${dependencyToken}` },
      tags: { endpoint: 'dependencies' },
    });
    requests.add(1);
    failures.add(!check(dep, { 'dependency probe is 200 or 503': (r) => r.status === 200 || r.status === 503 }));
  }
  sleep(1);
}
