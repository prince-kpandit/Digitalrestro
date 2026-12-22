import { requireMembership } from '@/lib/authz';
export const dynamic = 'force-dynamic';
export async function GET() {
  try {
    const { supabase, membership } = await requireMembership();
    if (!['owner', 'manager'].includes(membership.role)) return Response.json({ error: 'Forbidden' }, { status: 403 });
    const [recipes, inventory, alerts] = await Promise.all([
      supabase.from('recipe_ingredients').select('id,menu_item_id,inventory_item_id,quantity_per_menu_item').eq('restaurant_id', membership.restaurant_id),
      supabase.from('inventory_items').select('id,name,unit,quantity_on_hand,reorder_level,is_active').eq('restaurant_id', membership.restaurant_id).eq('is_active', true).order('name'),
      supabase.from('low_stock_alerts').select('id,inventory_item_id,quantity_at_alert,reorder_level_at_alert,opened_at').eq('restaurant_id', membership.restaurant_id).eq('status', 'open').order('opened_at', { ascending: false }),
    ]);
    if (recipes.error || inventory.error || alerts.error) return Response.json({ error: 'Inventory recipe data unavailable. Check migrations 0008 and 0020.' }, { status: 503 });
    return Response.json({ recipes: recipes.data ?? [], inventory: inventory.data ?? [], alerts: alerts.data ?? [] }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) { const m = error instanceof Error ? error.message : ''; return Response.json({ error: 'Could not load inventory recipes.' }, { status: m === 'UNAUTHENTICATED' ? 401 : 400 }); }
}
export async function POST(request: Request) {
  try {
    const { supabase, membership } = await requireMembership();
    if (!['owner', 'manager'].includes(membership.role)) return Response.json({ error: 'Forbidden' }, { status: 403 });
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    if (!body || Object.keys(body).some(k => !['menuItemId', 'inventoryItemId', 'quantity'].includes(k)) || typeof body.menuItemId !== 'string' || typeof body.inventoryItemId !== 'string' || typeof body.quantity !== 'number' || !Number.isFinite(body.quantity) || body.quantity <= 0 || body.quantity > 1000000) return Response.json({ error: 'Invalid recipe ingredient.' }, { status: 400 });
    const { data, error } = await supabase.rpc('set_recipe_ingredient', { p_restaurant_id: membership.restaurant_id, p_menu_item_id: body.menuItemId, p_inventory_item_id: body.inventoryItemId, p_quantity: body.quantity });
    if (error) return Response.json({ error: 'Could not save recipe. Check menu and inventory item.' }, { status: 400 });
    return Response.json(data, { status: 201 });
  } catch (error) { const m = error instanceof Error ? error.message : ''; return Response.json({ error: 'Could not save recipe.' }, { status: m === 'UNAUTHENTICATED' ? 401 : 400 }); }
}
