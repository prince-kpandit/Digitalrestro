# Phase 30 Release Audit

Phase 30 repository implementation adds option-aware ingredient deductions and audited wastage recording. It does not represent a live deployment or a production-readiness certification.

- Cash/counter-only customer payment policy preserved.
- Option ingredient mapping is tenant-scoped and writable only through owner/manager RPC authorization.
- Inventory deduction remains transactional with the order state transition and uses row locks plus the existing unique deduction ledger.
- Wastage requires an active owner/manager, validates quantity/reason, locks the inventory row, and refuses negative stock.
- Automated tests are static/repository-level checks; they do not execute PostgreSQL functions.
- Apply migration `0022_advanced_inventory_automation.sql` to staging and run database/RLS/concurrency checks before production.
- Build, typecheck and lint remain unverified until dependencies and a lockfile are available.
