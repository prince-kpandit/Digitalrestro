#!/usr/bin/env bash
# Repository-only final validation. This script never deploys or mutates a database.
set -Eeuo pipefail
ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

printf '%s\n' '== Smart Dine AI repository validation =='
command -v node >/dev/null || { echo 'BLOCKED: Node.js is required' >&2; exit 2; }
node --version

printf '\n%s\n' '== Shell syntax =='
for file in scripts/*.sh; do bash -n "$file"; done
printf '%s\n' 'PASS: shell syntax'

printf '\n%s\n' '== Migration sequence =='
node --input-type=module <<'NODE'
import fs from 'node:fs';
const dir = 'supabase/migrations';
const files = fs.readdirSync(dir).filter(x => /^\d+_.*\.sql$/.test(x)).sort();
if (!files.length) throw new Error('No active migrations found');
const numbers = files.map(x => Number(x.split('_', 1)[0]));
for (let i = 0; i < numbers.length; i++) {
  if (numbers[i] !== i + 1) throw new Error(`Migration sequence gap or duplicate at ${files[i]}`);
}
console.log(`PASS: ${files.length} contiguous active migrations (${files[0]} … ${files.at(-1)})`);
NODE

printf '\n%s\n' '== Automated tests =='
npm test

printf '\n%s\n' '== Release blockers =='
block=0
for item in package-lock.json node_modules; do
  if [[ -e "$item" ]]; then printf 'PRESENT: %s\n' "$item"; else printf 'BLOCKED: %s missing\n' "$item"; block=1; fi
done
if [[ -d node_modules ]]; then
  npm run lint
  npm run typecheck
  npm run build
else
  printf '%s\n' 'SKIPPED: lint, typecheck and production build require installed dependencies.'
  block=1
fi
if [[ "$block" -ne 0 ]]; then
  printf '\n%s\n' 'Repository tests passed, but release validation is BLOCKED. No deployment was attempted.' >&2
  exit 3
fi
printf '\n%s\n' 'PASS: repository validation complete. External staging, payment, load and restore drills remain separate.'
