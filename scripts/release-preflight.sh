#!/usr/bin/env bash
# Fail-closed gate before creating a production release bundle.
set -Eeuo pipefail

fail=0
fail_check() { printf 'BLOCKED: %s\n' "$1" >&2; fail=1; }
pass_check() { printf 'OK: %s\n' "$1"; }

if ! command -v node >/dev/null 2>&1; then
  fail_check 'Node.js 22.x is required'
else
  node_major="$(node -p 'Number(process.versions.node.split(".")[0])')"
  if (( node_major != 22 )); then fail_check "Node.js 22.x required (found $(node --version))"; else pass_check "Node.js $(node --version)"; fi
fi

if [[ -f package-lock.json ]]; then
  pass_check 'npm lockfile exists'
else
  fail_check 'package-lock.json is missing; create and review it, then use npm ci for reproducible installs'
fi

if [[ -d node_modules ]]; then
  pass_check 'node_modules exists (run npm ci from the reviewed lockfile before release)'
else
  fail_check 'dependencies are not installed'
fi

for file in package.json tsconfig.json next.config.ts docs/RELEASE_CHECKLIST.md; do
  [[ -s "$file" ]] && pass_check "required file: $file" || fail_check "required file missing/empty: $file"
done

if [[ -n "$(find . -maxdepth 1 -type f -name '.env*' ! -name '.env.example' -print -quit)" ]]; then
  fail_check 'local environment file detected in project root; remove it from release workspace'
else
  pass_check 'no local root .env file present'
fi

if (( fail )); then
  printf '\nProduction release is BLOCKED. Resolve every item above; this script does not deploy.\n' >&2
  exit 1
fi
printf '\nPreflight passed. Run npm ci, npm run lint, npm test, npm run typecheck, npm run build, staging validation and restore drill.\n'
