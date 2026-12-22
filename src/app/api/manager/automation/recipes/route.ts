import { NextRequest } from 'next/server';
import { requireMembership } from '@/lib/authz';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store, max-age=0' };

export async function GET() {
  try {
    const { supabase, membership } = await requireMembership();
    if (!['owner', 'manager'].includes(membership.role)) {
      return Response.json({ error: 'Forbidden' }, { status: 403, headers });
    }
    const { data, error } = await supabase
      .from('recipe_ingredients')
      .select('id, menu_item_id, inventory_item_id, quantity_per_menu_item, menu_items(name), inventory_items(name, unit)')
      .eq('restaurant_id', membership.restaurant_id)
      .order('created_at', { ascending: false });
    if (error) return Response.json({ error: 'Recipe mappings unavailable. Apply migration 0008.' }, { status: 503, headers });
    return Response.json({ recipes: data ?? [] }, { headers });
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    const status = message === 'UNAUTHENTICATED' ? 401 : message === 'FORBIDDEN' ? 403 : 400;
    return Response.json({ error: status === 401 ? 'Sign in required' : status === 403 ? 'Forbidden' : 'Select one active restaurant membership' }, { status, headers });
  }
}

export async function POST(request: NextRequest) {
  try {
    const { supabase, membership } = await requireMembership();
    if (!['owner', 'manager'].includes(membership.role)) {
      return Response.json({ error: 'Forbidden' }, { status: 403, headers });
    }
    const body: unknown = await request.json();
    if (!body || typeof body !== 'object') return Response.json({ error: 'Invalid request' }, { status: 400, headers });
    const input = body as Record<string, unknown>;
    const menuItemId = input.menu_item_id;
    const inventoryItemId = input.inventory_item_id;
    const quantity = input.quantity_per_menu_item;
    if (typeof menuItemId !== 'string' || typeof inventoryItemId !== 'string' ||
        typeof quantity !== 'number' || !Number.isFinite(quantity) || quantity <= 0 || quantity > 1_000_000) {
      return Response.json({ error: 'Valid menu item, inventory item and positive recipe quantity are required' }, { status: 400, headers });
    }
    const { data, error } = await supabase.rpc('set_recipe_ingredient', {
      p_restaurant_id: membership.restaurant_id,
      p_menu_item_id: menuItemId,
      p_inventory_item_id: inventoryItemId,
      p_quantity: quantity,
    });
    if (error) {
      const forbidden = /forbidden/i.test(error.message);
      return Response.json({ error: forbidden ? 'Forbidden' : 'Could not save recipe mapping' }, { status: forbidden ? 403 : 400, headers });
    }
    return Response.json(data, { status: 200, headers });
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    const status = message === 'UNAUTHENTICATED' ? 401 : message === 'FORBIDDEN' ? 403 : 400;
    return Response.json({ error: status === 401 ? 'Sign in required' : status === 403 ? 'Forbidden' : 'Invalid request or restaurant context' }, { status, headers });
  }
}
