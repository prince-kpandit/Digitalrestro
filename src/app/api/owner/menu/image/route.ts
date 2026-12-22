import { NextRequest } from 'next/server';
import { requireMembership } from '@/lib/authz';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function POST(request: NextRequest) {
  try {
    const { supabase, membership } = await requireMembership();
    if (!['owner', 'manager'].includes(membership.role)) return Response.json({ error: 'Owner or manager access required.' }, { status: 403 });
    const form = await request.formData();
    const file = form.get('file');
    if (!(file instanceof File) || file.size < 1 || file.size > 5 * 1024 * 1024) return Response.json({ error: 'Choose an image up to 5 MB.' }, { status: 400 });
    const allowed = new Map([['image/jpeg', 'jpg'], ['image/png', 'png'], ['image/webp', 'webp']]);
    const extension = allowed.get(file.type);
    if (!extension) return Response.json({ error: 'Only JPEG, PNG and WebP images are accepted.' }, { status: 415 });
    const bytes = new Uint8Array(await file.arrayBuffer());
    const valid = file.type === 'image/jpeg' ? bytes[0] === 0xff && bytes[1] === 0xd8
      : file.type === 'image/png' ? bytes.slice(0, 8).join(',') === '137,80,78,71,13,10,26,10'
      : bytes.slice(0, 4).join(',') === '82,73,70,70' && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP';
    if (!valid) return Response.json({ error: 'Image content does not match its file type.' }, { status: 415 });
    const path = `${membership.restaurant_id}/${crypto.randomUUID()}.${extension}`;
    const { error } = await supabase.storage.from('menu-images').upload(path, bytes, { contentType: file.type, upsert: false, cacheControl: '3600' });
    if (error) return Response.json({ error: 'Image upload unavailable. Apply migration 0020 and check storage configuration.' }, { status: 503 });
    const { data } = supabase.storage.from('menu-images').getPublicUrl(path);
    return Response.json({ image_url: data.publicUrl }, { status: 201, headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Upload failed.';
    return Response.json({ error: message === 'UNAUTHENTICATED' ? 'Sign in required.' : 'Could not upload image.' }, { status: message === 'UNAUTHENTICATED' ? 401 : 400 });
  }
}
