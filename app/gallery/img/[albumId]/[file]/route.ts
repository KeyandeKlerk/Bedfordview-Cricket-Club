import { createServerDb } from '@/lib/supabase/server'
import { GALLERY_BUCKET } from '@/lib/db/gallery'

export const dynamic = 'force-dynamic'

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
const ALBUM = new RegExp(`^${UUID}$`)
const FILE = new RegExp(`^${UUID}(-thumb)?\\.jpg$`)

/**
 * Serves a gallery image from the private bucket. The object is read with the visitor's OWN session, so the storage
 * policy (published + every tagged player consented; staff see drafts) decides on every request; anything the
 * policy hides is a plain 404. The response is private (no shared cache) and short-lived in the visitor's browser.
 */
export async function GET(_req: Request, ctx: { params: Promise<{ albumId: string; file: string }> }) {
  const { albumId, file } = await ctx.params
  if (!ALBUM.test(albumId) || !FILE.test(file)) return new Response('Not found', { status: 404 })
  const db = await createServerDb()
  const { data, error } = await db.storage.from(GALLERY_BUCKET).download(`${albumId}/${file}`)
  if (error || !data) return new Response('Not found', { status: 404 })
  return new Response(data, {
    headers: {
      'Content-Type': 'image/jpeg',
      'Cache-Control': 'private, max-age=300',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
