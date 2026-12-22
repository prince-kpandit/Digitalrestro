#!/usr/bin/env bash
# Safe, read-only HTTP acceptance checks for an explicitly supplied HTTPS staging host.
set -Eeuo pipefail

if [[ -z "${STAGING_BASE_URL:-}" ]]; then
  echo 'FAIL env: STAGING_BASE_URL is required' >&2; exit 1
fi
if [[ "$STAGING_BASE_URL" != https://* ]]; then
  echo 'FAIL env: STAGING_BASE_URL must use HTTPS' >&2; exit 1
fi
if [[ "$STAGING_BASE_URL" == *'@'* || "$STAGING_BASE_URL" == *'?'* || "$STAGING_BASE_URL" == *'#'* ]]; then
  echo 'FAIL env: STAGING_BASE_URL must be a clean HTTPS origin without embedded credentials, query, or fragment' >&2; exit 1
fi
base="${STAGING_BASE_URL%/}"
# Reject paths and non-origin forms to avoid accidentally probing an unintended URL.
if [[ "$base" == *'/'* || ! "$base" =~ ^https://[^/]+\.[^/]+$ ]]; then
  echo 'FAIL env: STAGING_BASE_URL must be a clean HTTPS origin with a valid hostname' >&2; exit 1
fi
if ! command -v curl >/dev/null 2>&1; then echo 'FAIL command: curl is required' >&2; exit 1; fi

tmp_headers="$(mktemp)"
trap 'rm -f "$tmp_headers"' EXIT

check_endpoint() {
  local endpoint="$1" expected_status="$2" status content_type request_id
  : > "$tmp_headers"
  status="$(curl --silent --show-error --output /dev/null --dump-header "$tmp_headers" \
    --write-out '%{http_code}' --connect-timeout 5 --max-time 15 --max-redirs 0 \
    --proto '=https' "$base$endpoint")" || {
      echo "FAIL request: $endpoint (network/TLS error)" >&2; exit 1;
    }
  if [[ "$status" != "$expected_status" ]]; then
    echo "FAIL endpoint: $endpoint returned HTTP $status (expected $expected_status)" >&2; exit 1
  fi
  content_type="$(awk 'BEGIN{IGNORECASE=1} /^content-type:/ {sub(/^[^:]*:[[:space:]]*/, ""); sub(/\r$/, ""); print tolower($0)}' "$tmp_headers" | tail -1)"
  request_id="$(awk 'BEGIN{IGNORECASE=1} /^x-request-id:/ {sub(/^[^:]*:[[:space:]]*/, ""); sub(/\r$/, ""); print $0}' "$tmp_headers" | tail -1)"
  if [[ "$content_type" != application/json* ]]; then
    echo "FAIL headers: $endpoint did not return JSON content type" >&2; exit 1
  fi
  if [[ ! "$request_id" =~ ^[0-9a-fA-F]{8}-([0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}$ ]]; then
    echo "FAIL headers: $endpoint missing server-generated X-Request-ID" >&2; exit 1
  fi
  if ! grep -Eiq '^x-content-type-options:[[:space:]]*nosniff\r?$' "$tmp_headers"; then
    echo "FAIL headers: $endpoint missing X-Content-Type-Options: nosniff" >&2; exit 1
  fi
  if ! grep -Eiq '^cache-control:.*no-store' "$tmp_headers"; then
    echo "FAIL headers: $endpoint missing no-store cache policy" >&2; exit 1
  fi
  echo "OK   $endpoint HTTP $status; JSON, request ID, security and cache headers verified"
}

check_endpoint '/api/health' 200
check_endpoint '/api/health/ready' 200

# Staging probe does not validate database queries, tenant isolation, payments, load capacity, or backup recovery.
echo 'Staging HTTP acceptance checks passed. This does not validate database queries, payments, RLS, load capacity, or backup recovery.'
