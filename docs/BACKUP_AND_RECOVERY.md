# Backup and disaster recovery runbook

This repository supplies encrypted logical-backup and restore scripts. It does **not** enable backups in the Supabase account; an operator must configure the managed service and credentials. The active source tree currently contains 41 contiguous SQL migrations; validate the target migration history before and after any restore.

## Required production controls

1. Enable Supabase Point-in-Time Recovery (PITR) for the production project, subject to the chosen Supabase plan and retention requirements.
2. Create an independent daily encrypted logical backup using `scripts/backup-supabase.sh`.
3. Store the age private identity offline in a secrets manager or hardware-protected vault. Only the public recipient belongs in the backup job environment.
4. Configure `RCLONE_REMOTE` to a separate off-site object-storage bucket. Enable bucket versioning, server-side encryption, restricted write/read identities and deletion protection/object lock where available.
5. Monitor job exit status, backup age, file size and off-site replication. Alert if no successful backup has completed within 26 hours.
6. Keep a documented retention policy. The script defaults to 14 days locally; configure longer off-site retention/lifecycle separately.
7. Perform a restore drill at least monthly into an isolated staging project. Record restore duration, row counts, login, menu, order, payment ledger and staff workflow checks.

## Backup job

Dependencies: PostgreSQL client tools (`pg_dump`), `age`, and optionally `rclone`.

Required environment:

- `DATABASE_URL`: Supabase Postgres connection string stored as a secret.
- `BACKUP_AGE_RECIPIENT`: age public recipient, never the private key.
- `BACKUP_DIR`: local backup directory (default `./backups`).
- `RCLONE_REMOTE`: optional configured off-site remote, e.g. `secure-bucket:smart-dine-ai/prod`.
- `BACKUP_RETENTION_DAYS`: local retention (default 14).

Example scheduler (run as a dedicated service account, not root):

```cron
17 2 * * * cd /srv/smart-dine-ai && /usr/bin/env bash scripts/backup-supabase.sh >> /var/log/sda-backup.log 2>&1
```

The script streams `pg_dump` directly into `age`; it does not write a plaintext dump to disk. It also writes a SHA-256 checksum and optionally replicates both encrypted artifacts off-site.

## Restore drill

Use a fresh staging database. Never test restore against production. Set `BACKUP_AGE_IDENTITY` to the protected private identity file and `BACKUP_FILE` to the encrypted dump. The script requires the explicit `CONFIRM_RESTORE=YES_REPLACE_TARGET_DATABASE` acknowledgement because `pg_restore --clean` is destructive.

After restore, run the migration history check, auth/login checks, tenant isolation tests, public QR ordering test, payment ledger reconciliation and application smoke tests. A successful command exit alone is not proof of application recovery.

## Recovery objectives

Choose and document business-approved RPO/RTO targets. A reasonable initial operational target to evaluate is RPO ≤ 24 hours from independent backups (PITR can improve this) and RTO ≤ 4 hours, but these are targets only until measured in restore drills. Do not advertise them as achieved without evidence.

## Operational hardening added in v1.0 reliability phase

- Backup jobs use restrictive file permissions (`umask 077`, directory mode `0700`) and an exclusive `flock` to prevent overlapping runs.
- Encrypted backup output is staged in the backup directory and published only after the `pg_dump | age` pipeline succeeds; plaintext dumps are never written to disk.
- A portable SHA-256 sidecar is generated. When `RCLONE_REMOTE` is configured, both artifacts are copied and checked against the remote before the job reports success.
- Restore refuses missing/empty artifacts, unreadable identity files, missing checksum sidecars, and checksum mismatches. Restore remains explicitly destructive and uses a single transaction where supported by `pg_restore`.
- A lightweight `/api/health` liveness endpoint is available for platform health checks. It intentionally does not query the database and does not disclose secret/configuration state; use separate authenticated monitoring for dependency health.

These changes harden the scripts but do not mean backups are scheduled, off-site storage is configured, or a restore drill has passed. Operators must execute and document those steps in the target environment.
