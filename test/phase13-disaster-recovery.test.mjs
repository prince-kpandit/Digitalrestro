import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const restore = await readFile(new URL('../scripts/restore-supabase.sh', import.meta.url), 'utf8');
const validate = await readFile(new URL('../scripts/validate-backup.sh', import.meta.url), 'utf8');
const preflight = await readFile(new URL('../scripts/backup-preflight.sh', import.meta.url), 'utf8');
const backup = await readFile(new URL('../scripts/backup-supabase.sh', import.meta.url), 'utf8');

test('restore requires explicit destructive acknowledgement', () => {
  assert.match(restore, /CONFIRM_RESTORE.*YES_REPLACE_TARGET_DATABASE/);
});

test('restore requires exact parsed target database hostname acknowledgement', () => {
  assert.match(restore, /RESTORE_TARGET_HOST_CONFIRM/);
  assert.match(restore, /new URL\(process\.argv\[1\]\)/);
});

test('restore validates checksum, decryptability and archive before destructive restore', () => {
  assert.match(restore, /validate-backup\.sh/);
  assert.ok(restore.indexOf('validate-backup.sh') < restore.indexOf('pg_restore --clean'));
  assert.match(validate, /sha256sum --check --status/);
  assert.match(validate, /age --decrypt/);
  assert.match(validate, /pg_restore --list/);
  assert.match(validate, /\| pg_restore/);
});

test('backup preflight validates required tools, public recipient and retention bounds', () => {
  for (const tool of ['pg_dump', 'age', 'sha256sum', 'flock']) assert.match(preflight, new RegExp(tool));
  assert.match(preflight, /age1/);
  assert.match(preflight, /BACKUP_RETENTION_DAYS/);
  assert.match(preflight, /9999/);
});

test('backup pipeline remains encrypted without plaintext dump files', () => {
  assert.match(backup, /pg_dump[\s\S]*\| age/);
  assert.doesNotMatch(backup, /pg_dump[^\n]*--file/);
  assert.match(backup, /umask 077/);
  assert.match(backup, /flock -n/);
});
