# Phase 51 — Dependency Reproducibility & Build Gate

## Changes made

- Declared the supported toolchain in `package.json`: Node.js 22.x and npm 10.x, with npm 10.9.2 as the package manager baseline.
- Added `.npmrc` with strict engine enforcement and exact-version saves for future dependency changes.
- Changed GitHub Actions to require a reviewed `package-lock.json` and use `npm ci`; CI now fails closed rather than silently resolving fresh semver ranges.
- Fixed two TypeScript/TSX syntax defects found by invoking the globally available TypeScript parser: an apostrophe inside a single-quoted API error string and escaped backticks in a JSX `className` template expression.
- Added regression tests for both syntax defects, toolchain declarations, and the lockfile gate.

## Validation in this workspace

- `npm test`: run after changes; results are recorded in the release handoff.
- Shell syntax and migration numbering: run as part of final validation.
- A global `tsc --noEmit` invocation initially exposed the two syntax defects above. After correction, parsing proceeds but full typechecking remains blocked by missing project packages and Node/React/Next declarations.
- `npm install --package-lock-only --ignore-scripts --no-audit --no-fund` timed out while attempting registry resolution. No lockfile was fabricated.

## Remaining release blockers

1. Generate and review `package-lock.json` using Node 22.x/npm 10.x in a network-enabled trusted environment, then commit it.
2. Run `npm ci`, `npm run lint`, `npm run typecheck`, and `npm run build` with that lockfile.
3. Resolve any real lint/type/build findings.
4. Continue staging database, RLS, email/cron, backup-restore, and load acceptance.

**Status: NOT APPROVED FOR PRODUCTION.** No live database, staging host, external provider, or production deployment was accessed by this phase.
