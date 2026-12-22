#!/usr/bin/env bash
# Validate the dedicated backup runner before enabling its scheduled job.
set -Eeuo pipefail

fail=0
for cmd in pg_dump age sha256sum flock; do
  if command -v "$cmd" >/dev/null 2>&1; then
    printf 'OK   command: %s\n' "$cmd"
  else
    printf 'MISS command: %s\n' "$cmd"
    fail=1
  fi
done

if [[ -n "${BACKUP_AGE_RECIPIENT:-}" && "$BACKUP_AGE_RECIPIENT" == age1* ]]; then
  echo 'OK   BACKUP_AGE_RECIPIENT is present (value hidden)'
else
  echo 'MISS BACKUP_AGE_RECIPIENT must be an age1 public recipient' >&2
  fail=1
fi

retention="${BACKUP_RETENTION_DAYS:-14}"
if [[ "$retention" =~ ^[1-9][0-9]{0,3}$ ]]; then
  printf 'OK   BACKUP_RETENTION_DAYS: %s\n' "$retention"
else
  echo 'MISS BACKUP_RETENTION_DAYS must be an integer from 1 to 9999' >&2
  fail=1
fi

if [[ -n "${RCLONE_REMOTE:-}" ]]; then
  if command -v rclone >/dev/null 2>&1; then
    echo 'OK   rclone available for off-site replication'
  else
    echo 'MISS RCLONE_REMOTE is set but rclone is unavailable' >&2
    fail=1
  fi
fi

if [[ "$fail" -ne 0 ]]; then
  echo 'Backup preflight failed; do not enable the scheduled backup job.' >&2
  exit 1
fi
echo 'Backup preflight passed. This checks local prerequisites only; it does not prove remote access or a successful backup.'
