# Phase 9 — Database and API Integration Validation

## Purpose

Phase 9 adds a repeatable, read-only database security verification against a real Supabase **staging** database. It checks the deployed database catalog rather than relying only on source-text unit tests.

## Run against staging

1. Create a dedicated Supabase staging project and apply the active migrations in order (`0001` through `0012`). Do not apply files in `supabase/legacy_migrations_unapplied/`.
2. Use a database connection string for that staging project with a role allowed to inspect PostgreSQL catalog privileges (normally the project database owner).
3. Install PostgreSQL client tools (`psql`).
4. Set `SUPABASE_DB_URL` in the shell or CI secret store. Do not commit it or paste it into logs.
5. Run:

   ```bash
   npm run db:security-audit
   ```

The script is read-only. It fails if core tenant tables do not have RLS, if anonymous/authenticated roles have direct core-table write privileges, if restricted QR/payment RPCs are callable by client roles, or if expected role-checked operational RPC grants are missing.

## What this does not prove

- It does not create test users or exercise row-level policies as Owner, Manager, Kitchen, Staff, and a user from another restaurant.
- It does not test every API request/response, payment provider sandbox, Redis behavior, race condition, browser flow, or real traffic capacity.
- It does not validate backup contents or perform a restore.

Those checks remain mandatory before production approval. In particular, perform a manual or automated role matrix using at least two restaurants and users with different roles. Verify that cross-tenant reads are empty and unauthorized writes fail at the database boundary.

## Dependency/build status

`package-lock.json` is still absent in this source archive. Run `npm install` in a network-enabled environment, review and commit the generated lockfile, then use `npm ci` in CI. Do not treat source-only Node tests as a substitute for `npm run lint`, `npm run typecheck`, or `npm run build`.

## Release decision

**NOT APPROVED FOR PRODUCTION** until the database audit passes on staging, role-matrix tests pass, lint/typecheck/build pass, payment sandbox flows pass, and a backup restore drill is documented.
