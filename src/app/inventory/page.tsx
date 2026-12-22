import { createClient } from '@/lib/supabase/server';
import InventoryBoard from './ui';
export default async function InventoryPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return <main className="p-6">Please sign in.</main>;
  const { data: memberships } = await supabase.from('restaurant_memberships')
    .select('restaurant_id,role').eq('user_id', user.id).eq('is_active', true);
  if (!memberships?.length) return <main className="p-6">Inventory access denied.</main>;
  if (memberships.length !== 1) return <main className="p-6">Select a restaurant workspace first.</main>;
  const member = memberships[0];
  if (!['owner', 'manager'].includes(member.role)) return <main className="p-6">Inventory access denied.</main>;
  const [{ data: ingredients }, { data: expenses }] = await Promise.all([
    supabase.from('inventory_items').select('id,name,unit,quantity_on_hand,reorder_level,unit_cost_paisa,is_active')
      .eq('restaurant_id', member.restaurant_id).eq('is_active', true).order('name'),
    supabase.from('restaurant_expenses').select('id,category,description,amount_paisa,expense_date')
      .eq('restaurant_id', member.restaurant_id).order('expense_date', { ascending: false }).limit(20),
  ]);
  return <InventoryBoard initialItems={ingredients ?? []} initialExpenses={expenses ?? []} />;
}
