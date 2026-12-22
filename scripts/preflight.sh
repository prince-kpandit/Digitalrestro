#!/usr/bin/env bash
set -Eeuo pipefail

fail=0
check_command() {
  if command -v "$1" >/dev/null 2>&1; then
    printf 'OK   command: %s\n' "$1"
  else
    printf 'MISS command: %s\n' "$1"
    fail=1
  fi
}
check_env() {
  local name="$1"
  if [[ -n "${!name:-}" ]]; then
    printf 'OK   env: %s is set\n' "$name"
  else
    printf 'MISS env: %s is not set\n' "$name"
    fail=1
  fi
}

check_command node
check_command npm
check_env NEXT_PUBLIC_SUPABASE_URL
check_env NEXT_PUBLIC_SUPABASE_ANON_KEY
check_env SUPABASE_SERVICE_ROLE_KEY
check_env UPSTASH_REDIS_REST_URL
check_env UPSTASH_REDIS_REST_TOKEN

if [[ -n "${UPSTASH_REDIS_REST_URL:-}" && "${UPSTASH_REDIS_REST_URL}" != https://* ]]; then
  printf 'MISS env: UPSTASH_REDIS_REST_URL must use HTTPS\n'
  fail=1
fi

# Production requires HTTPS app URL. Online payment integrations are disabled.
if [[ "${NODE_ENV:-}" == "production" ]]; then
  check_env APP_BASE_URL
  if [[ "${APP_BASE_URL:-}" != https://* ]]; then
    printf 'MISS env: APP_BASE_URL must use HTTPS in production\n'
    fail=1
  fi
  # Online payment providers are intentionally disabled; no provider credentials are required.

fi

if [[ "$fail" -ne 0 ]]; then
  printf '\nPreflight failed. No secret values were printed.\n' >&2
  exit 1
fi
printf '\nPreflight passed. Run tests, typecheck, build, staging smoke tests and restore drill before release.\n'
