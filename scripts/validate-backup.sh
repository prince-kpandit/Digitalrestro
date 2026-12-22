#!/usr/bin/env bash
# Non-destructive verification of an encrypted PostgreSQL backup.
set -Eeuo pipefail
umask 077

: "${BACKUP_AGE_IDENTITY:?Set BACKUP_AGE_IDENTITY to the age private identity file}"
: "${BACKUP_FILE:?Set BACKUP_FILE to the encrypted .dump.age file}"

[[ -f "$BACKUP_FILE" && -s "$BACKUP_FILE" ]] || { echo 'Backup file is missing or empty.' >&2; exit 1; }
[[ -f "$BACKUP_AGE_IDENTITY" && -r "$BACKUP_AGE_IDENTITY" ]] || { echo 'Age identity file is missing or unreadable.' >&2; exit 1; }
command -v age >/dev/null || { echo 'age is required' >&2; exit 1; }
command -v pg_restore >/dev/null || { echo 'pg_restore is required' >&2; exit 1; }
command -v sha256sum >/dev/null || { echo 'sha256sum is required' >&2; exit 1; }

backup_dir="$(cd "$(dirname "$BACKUP_FILE")" && pwd)"
backup_name="$(basename "$BACKUP_FILE")"
checksum="$BACKUP_FILE.sha256"
[[ -f "$checksum" && -s "$checksum" ]] || { echo 'Backup checksum sidecar is missing; refusing validation.' >&2; exit 1; }
(
  cd "$backup_dir"
  sha256sum --check --status "$(basename "$checksum")"
) || { echo 'Backup checksum verification failed.' >&2; exit 1; }

# Decrypt only through a pipe; never persist plaintext database contents.
age --decrypt --identity "$BACKUP_AGE_IDENTITY" "$BACKUP_FILE" \
  | pg_restore --list --file=/dev/null -

echo "Backup validation passed: $backup_name (checksum + decryption + PostgreSQL archive listing)."
