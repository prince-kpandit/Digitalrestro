#!/usr/bin/env bash
set -euo pipefail

if [[ -z "${SUPABASE_DB_URL:-}" ]]; then
  echo "SUPABASE_DB_URL is required (use a staging database, never production for the first run)." >&2
  exit 2
fi

command -v psql >/dev/null 2>&1 || {
  echo "psql is required. Install PostgreSQL client tools first." >&2
  exit 2
}

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
psql "$SUPABASE_DB_URL" --no-psqlrc --set ON_ERROR_STOP=1 --file "$SCRIPT_DIR/verify-db-security.sql"
