import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const root = process.cwd();
const migration = fs.readFileSync(path.join(root,'supabase/migrations/0022_advanced_inventory_automation.sql'),'utf8');

test('phase 30 migration adds tenant-scoped option ingredient recipes',()=>{
  assert.match(migration,/create table if not exists public\.recipe_option_ingredients/);
  assert.match(migration,/option_kind text not null check \(option_kind in \('variant','addon'\)\)/);
  assert.match(migration,/foreign key \(inventory_item_id, restaurant_id\)/);
  assert.match(migration,/set_recipe_option_ingredient/);
});
test('order acceptance deducts base and selected variant/add-on ingredients atomically',()=>{
  assert.match(migration,/create or replace function public\.deduct_recipe_inventory_on_accept/);
  assert.match(migration,/jsonb_array_elements\(coalesce\(oi\.option_snapshot/);
  assert.match(migration,/roi\.option_kind=opt->>'kind'/);
  assert.match(migration,/for update/);
  assert.match(migration,/insufficient inventory/);
  assert.match(migration,/order_inventory_deductions/);
});
test('wastage is audited and cannot make stock negative',()=>{
  assert.match(migration,/create table if not exists public\.inventory_wastage/);
  assert.match(migration,/create or replace function public\.record_inventory_wastage/);
  assert.match(migration,/if v_item\.quantity_on_hand<p_quantity then raise exception 'insufficient stock for wastage'/);
  assert.match(migration,/'inventory\.wastage\.recorded'/);
  assert.match(migration,/grant execute on function public\.record_inventory_wastage\(uuid,uuid,numeric,text\) to authenticated/);
});
test('privileged inventory functions reject public and anonymous execution',()=>{
  assert.match(migration,/revoke all on function public\.set_recipe_option_ingredient\([^;]+ from public,anon/);
  assert.match(migration,/revoke all on function public\.record_inventory_wastage\([^;]+ from public,anon/);
});

test('wastage API validates input and delegates tenant identity from membership',()=>{
  const route = fs.readFileSync(path.join(root,'src/app/api/inventory/wastage/route.ts'),'utf8');
  assert.match(route,/requireMembership/);
  assert.match(route,/\['owner', 'manager'\]/);
  assert.match(route,/membership\.restaurant_id/);
  assert.match(route,/record_inventory_wastage/);
  assert.match(route,/body\.quantity <= 0/);
});

test('public QR menu hides option choices when their configured ingredient stock is insufficient',()=>{
  assert.match(migration,/create or replace function public\.get_public_qr_menu/);
  assert.match(migration,/roi\.option_kind='variant'/);
  assert.match(migration,/roi\.option_kind='addon'/);
  assert.match(migration,/inv\.quantity_on_hand<roi\.quantity_per_option/);
});
