# Phase 43 — Staff, Shifts & Attendance

## Delivered
- Owner/manager staff workspace lists current restaurant memberships and roles. Existing membership invitations and role changes remain outside this phase; no auth-user invitation or email is sent.
- Owner/manager can schedule a shift for an active staff, kitchen or manager membership, with a label and start/end timestamps.
- Staff, kitchen and manager users can clock themselves in and out.
- Attendance is tenant-scoped; staff can read their own attendance while owner/manager can review the restaurant's recent attendance.
- Database constraints prevent multiple open attendance records for one membership and reject invalid clock ranges. RLS is enabled for both tables.

## Migration
Apply `0035_staff_shifts_attendance.sql` after reviewing it in the target Supabase project. It has not been applied to any live database in this workflow.

## Limitations
- No payroll, salary calculation, leave management, biometric/geofence verification, invitation workflow, or role editing.
- Staff identity in this basic directory is shown as a short user ID because the app's membership schema does not currently store a staff display name or profile email.
- Shift overlap warnings and overtime calculations are not included.
- Attendance clock-in records the server/database time; client-provided timestamps are not accepted.
