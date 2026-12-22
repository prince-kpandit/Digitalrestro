import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
const migration=readFileSync(new URL('../supabase/migrations/0033_billing_invoices.sql',import.meta.url),'utf8');
const route=readFileSync(new URL('../src/app/api/staff/invoices/route.ts',import.meta.url),'utf8');
const page=readFileSync(new URL('../src/app/staff/invoices/[id]/page.tsx',import.meta.url),'utf8');
const board=readFileSync(new URL('../src/app/kitchen/ui.tsx',import.meta.url),'utf8');
test('billing invoice migration creates immutable tenant-scoped invoice snapshots',()=>{
 assert.match(migration,/create table public\.billing_invoices/i); assert.match(migration,/unique \(restaurant_id, order_id\)/i); assert.match(migration,/enable row level security/i); assert.match(migration,/revoke all on public\.billing_invoices from anon, authenticated/i);
});
test('invoice issuance requires staff membership and already-paid order',()=>{
 assert.match(migration,/role in \('owner','manager','staff'\)/i); assert.match(migration,/v_order\.payment_state <> 'paid'/i); assert.match(migration,/staff-confirmed/i); assert.match(route,/issue_paid_order_invoice/);
});
test('invoice snapshot includes item and tax/discount breakdown with cash-counter method',()=>{
 for(const field of ['items','subtotal_minor','discount_minor','tax_minor','total_minor','payment_method','pan_vat_number']) assert.ok(migration.includes(`'${field}'`),`missing ${field}`);
 assert.match(migration,/cash|counter/i);
});
test('staff order board links to printable invoice and invoice uses browser print',()=>{
 assert.match(board,/Create \/ View Invoice/); assert.match(board,/View \/ Print Invoice/); assert.match(page,/window\.print\(\)/); assert.match(page,/Save as PDF/);
});
test('migration sequence now ends at 0041 without gaps',()=>{
 const files=readdirSync(new URL('../supabase/migrations/',import.meta.url)).filter(x=>/^\d{4}_.*\.sql$/.test(x)).sort(); assert.equal(files.length,41); assert.deepEqual(files.map(f=>Number(f.slice(0,4))),Array.from({length:41},(_,i)=>i+1));
});
