import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
const migration=readFileSync('supabase/migrations/0035_staff_shifts_attendance.sql','utf8');
test('Phase 43 creates tenant-scoped shift and attendance tables with RLS',()=>{assert.match(migration,/create table if not exists public\.staff_shifts/);assert.match(migration,/create table if not exists public\.staff_attendance/);assert.match(migration,/enable row level security/);assert.match(migration,/staff_shifts_manager_write/);assert.match(migration,/staff_attendance_self_insert/);});
test('attendance prevents multiple open clock-ins and validates clock order',()=>{assert.match(migration,/staff_attendance_one_open_shift_idx/);assert.match(migration,/clock_out_at > clock_in_at/);});
test('staff API supports self clock-in/out and owner shift scheduling',()=>{const a=readFileSync('src/app/api/staff/attendance/route.ts','utf8');const o=readFileSync('src/app/api/owner/staff/route.ts','utf8');assert.match(a,/clock_in/);assert.match(a,/clock_out/);assert.match(o,/create_shift/);assert.match(o,/membership\.restaurant_id/);});
test('migration sequence ends at 0041 without gaps',()=>{const files=readdirSync('supabase/migrations').filter(x=>/^\d{4}_.*\.sql$/.test(x)).sort();assert.equal(files.length,41);assert.deepEqual(files.map(f=>Number(f.slice(0,4))),Array.from({length:41},(_,i)=>i+1));});
