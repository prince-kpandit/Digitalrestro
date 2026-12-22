#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

: "${DATABASE_URL:?Set DATABASE_URL to the TARGET Supabase Postgres connection string}"
: "${BACKUP_AGE_IDENTITY:?Set BACKUP_AGE_IDENTITY to the age private identity file}"
: "${BACKUP_FILE:?Set BACKUP_FILE to the encrypted .dump.age file}"

if [[ "${CONFIRM_RESTORE:-}" != "YES_REPLACE_TARGET_DATABASE" ]]; then
  echo 'Refusing restore. Set CONFIRM_RESTORE=YES_REPLACE_TARGET_DATABASE after verifying the target project.' >&2
  exit 2
fi
command -v node >/dev/null || { echo 'Node.js is required to validate the target database host.' >&2; exit 1; }

# Require an exact host acknowledgement to reduce the chance of restoring into the wrong project.
target_host="$(node -e 'try { const u = new URL(process.argv[1]); if (u.protocol !== "postgres:" && u.protocol !== "postgresql:") process.exit(2); process.stdout.write(u.hostname); } catch { process.exit(2); }' "$DATABASE_URL")" \
  || { echo 'DATABASE_URL is not a valid PostgreSQL URL.' >&2; exit 1; }
if [[ -z "$target_host" || "${RESTORE_TARGET_HOST_CONFIRM:-}" != "$target_host" ]]; then
  echo 'Refusing restore. Set RESTORE_TARGET_HOST_CONFIRM to the exact hostname parsed from DATABASE_URL.' >&2
  exit 2
fi

# Verify checksum, decryptability and archive structure before making destructive database changes.
"$(dirname "$0")/validate-backup.sh"

command -v age >/dev/null || { echo 'age is required' >&2; exit 1; }
command -v pg_restore >/dev/null || { echo 'pg_restore is required' >&2; exit 1; }

# Restore is intentionally explicit and destructive. Decryption streams directly to pg_restore.
age --decrypt --identity "$BACKUP_AGE_IDENTITY" "$BACKUP_FILE" \
  | pg_restore --clean --if-exists --no-owner --no-acl --exit-on-error --single-transaction --dbname "$DATABASE_URL" -

echo 'Restore command completed. Run application smoke tests and data-integrity checks before promoting the target.'
