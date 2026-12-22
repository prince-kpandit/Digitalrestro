#!/usr/bin/env bash
set -euo pipefail

: "${TARGET_URL:?Set TARGET_URL to your owned HTTPS staging deployment}"
: "${LOAD_TEST_ALLOWED_HOSTS:?Set comma-separated exact staging hostnames}"
[[ "${ALLOW_LOAD_TEST:-}" == "true" ]] || { echo "Refusing load test: set ALLOW_LOAD_TEST=true after confirming staging ownership." >&2; exit 2; }
[[ "$TARGET_URL" == https://* ]] || { echo "Refusing non-HTTPS target." >&2; exit 2; }
command -v k6 >/dev/null 2>&1 || { echo "k6 is required; install it on the load-test runner." >&2; exit 127; }

TARGET_HOST="$(node -e 'process.stdout.write(new URL(process.argv[1]).hostname)' "$TARGET_URL")"
case ",${LOAD_TEST_ALLOWED_HOSTS,,}," in
  *,"${TARGET_HOST,,}",*) ;;
  *) echo "Refusing target host not listed in LOAD_TEST_ALLOWED_HOSTS: $TARGET_HOST" >&2; exit 2 ;;
esac

exec k6 run loadtest/k6-smoke.js
