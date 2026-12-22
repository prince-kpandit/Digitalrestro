# Phase 13 — Disaster recovery and operational safeguards

## Changes in this phase

- Added `scripts/backup-preflight.sh` to check the dedicated backup runner's required commands, age public recipient format, retention bounds and optional rclone availability without printing secret values.
- Added `scripts/validate-backup.sh` for non-destructive verification of the checksum, age decryption and PostgreSQL custom-archive structure. Decrypted SQL/database contents are streamed through a pipe and are not written to disk.
- Hardened `scripts/restore-supabase.sh`: restore still requires the explicit destructive acknowledgement and now also requires `RESTORE_TARGET_HOST_CONFIRM` to exactly match the hostname parsed from `DATABASE_URL`. It validates the backup before invoking the destructive restore.
- Added regression tests for these invariants and package scripts `npm run backup:preflight` and `npm run backup:validate`.

## Operator procedure

1. Run `bash scripts/backup-preflight.sh` on the dedicated backup runner with `BACKUP_AGE_RECIPIENT` and optional `BACKUP_RETENTION_DAYS` / `RCLONE_REMOTE` configured.
2. Run the scheduled encrypted backup and verify that both the `.dump.age` and `.sha256` files are replicated to the independent storage target.
3. For a restore drill, use a disposable staging database and set `DATABASE_URL`, `BACKUP_AGE_IDENTITY`, `BACKUP_FILE`, `CONFIRM_RESTORE=YES_REPLACE_TARGET_DATABASE`, and `RESTORE_TARGET_HOST_CONFIRM` to the exact database hostname. Run `scripts/restore-supabase.sh`.
4. After restore, run database migration-history checks, tenant-isolation/RLS checks, application smoke tests, and business data reconciliation. Record measured RPO and RTO.

## What is not proven by this code change

No live database, age key, object-storage remote, hosting platform, or staging environment was available in this workspace. Therefore no real backup, off-site replication, database restore, RLS audit, traffic/load test, alert delivery, or recovery-time measurement has been performed. Configure PITR and independent backups in the Supabase project and complete a restore drill before production approval. Do not claim zero downtime or guaranteed recovery based on these scripts alone.
