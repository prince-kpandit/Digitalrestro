#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

: "${DATABASE_URL:?Set DATABASE_URL to the Supabase Postgres connection string}"
: "${BACKUP_AGE_RECIPIENT:?Set BACKUP_AGE_RECIPIENT to an age public recipient}"

BACKUP_DIR="${BACKUP_DIR:-./backups}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"
if [[ ! "$RETENTION_DAYS" =~ ^[1-9][0-9]{0,3}$ ]]; then
  echo 'BACKUP_RETENTION_DAYS must be an integer from 1 to 9999' >&2
  exit 1
fi
mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
command -v pg_dump >/dev/null || { echo 'pg_dump is required' >&2; exit 1; }
command -v age >/dev/null || { echo 'age is required' >&2; exit 1; }
command -v sha256sum >/dev/null || { echo 'sha256sum is required' >&2; exit 1; }
command -v flock >/dev/null || { echo 'flock is required to prevent overlapping backup jobs' >&2; exit 1; }

# Prevent concurrent scheduled/manual jobs from racing on the same backup directory.
exec 9>"$BACKUP_DIR/.backup.lock"
if ! flock -n 9; then
  echo 'Another backup job is already running; exiting.' >&2
  exit 1
fi

stamp="$(date -u +%Y%m%dT%H%M%SZ)"
out="$BACKUP_DIR/smart-dine-ai-$stamp.dump.age"
tmpdir="$(mktemp -d "$BACKUP_DIR/.smart-dine-ai-$stamp.XXXXXX")"
tmp="$tmpdir/backup.dump.age"
cleanup() { rm -rf "$tmpdir"; }
trap cleanup EXIT

if [[ -e "$out" || -e "$out.sha256" ]]; then
  echo "Backup already exists for timestamp $stamp; refusing to overwrite." >&2
  exit 1
fi

# Stream directly into encryption; never write a plaintext database dump to disk.
pg_dump --format=custom --no-owner --no-acl "$DATABASE_URL" \
  | age --recipient "$BACKUP_AGE_RECIPIENT" --output "$tmp"

[[ -s "$tmp" ]] || { echo 'Encrypted backup is empty; refusing to publish it.' >&2; exit 1; }
mv -- "$tmp" "$out"
(
  cd "$BACKUP_DIR"
  sha256sum "$(basename "$out")" > "$(basename "$out").sha256"
)

# Optional off-site replication. Configure a separate, versioned and access-restricted bucket.
if [[ -n "${RCLONE_REMOTE:-}" ]]; then
  command -v rclone >/dev/null || { echo 'RCLONE_REMOTE is set but rclone is missing' >&2; exit 1; }
  rclone copy "$out" "$RCLONE_REMOTE"
  rclone copy "$out.sha256" "$RCLONE_REMOTE"
  rclone check "$BACKUP_DIR" "$RCLONE_REMOTE" --include "$(basename "$out")" --include "$(basename "$out").sha256" --one-way
fi

find "$BACKUP_DIR" -type f \
  \( -name 'smart-dine-ai-*.dump.age' -o -name 'smart-dine-ai-*.dump.age.sha256' \) \
  -mtime "+$RETENTION_DAYS" -delete
printf 'Encrypted backup created and verified: %s\n' "$out"
