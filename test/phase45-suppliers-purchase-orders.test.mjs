import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
const migration=readFileSync('supabase/migrations/0037_suppliers_purchase_orders.sql','utf8');
const suppliers=readFileSync('src/app/api/inventory/suppliers/route.ts','utf8');
const orders=readFileSync('src/app/api/inventory/purchase-orders/route.ts','utf8');
const receive=readFileSync('src/app/api/inventory/purchase-orders/[id]/receive/route.ts','utf8');
test('supplier and purchase-order data is tenant scoped with manager read policies',()=>{
 for(const table of ['inventory_suppliers','inventory_purchase_orders','inventory_purchase_order_lines']) assert.match(migration,new RegExp(`create table public\\.${table}`));
 assert.match(migration,/restaurant_id uuid not null/); assert.match(migration,/enable row level security/); assert.match(migration,/m\.restaurant_id=inventory_purchase_orders\.restaurant_id/);
});
test('purchase orders validate supplier, active items and bounded lines',()=>{
 assert.match(migration,/create_inventory_purchase_order/); assert.match(migration,/jsonb_array_length\(p_lines\) not between 1 and 100/); assert.match(migration,/i\.restaurant_id=p_restaurant_id and i\.is_active/);
});
test('receiving is atomic, prevents over-receipt and records stock movements',()=>{
 assert.match(migration,/receive_inventory_purchase_order/); assert.match(migration,/for update/); assert.match(migration,/quantity_received\+v_qty>v_line\.quantity_ordered/); assert.match(migration,/purchase_order_receipt:/); assert.match(migration,/inventory\.purchase_order\.received/);
});
test('API endpoints enforce owner/manager and validate payloads',()=>{
 for(const source of [suppliers,orders,receive]) { assert.match(source,/owner.*manager/); assert.match(source,/membership\.restaurant_id/); }
 assert.match(orders,/Number\.isSafeInteger\(l\.unitCostPaisa\)/); assert.match(receive,/Array\.isArray\(b\.receipts\)/);
});
test('migration sequence ends at 0041 without gaps',()=>{const files=readdirSync('supabase/migrations').filter(x=>/^\d{4}_.*\.sql$/.test(x)).sort();assert.equal(files.length,41);assert.deepEqual(files.map(f=>Number(f.slice(0,4))),Array.from({length:41},(_,i)=>i+1));});
