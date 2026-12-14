import type { Database } from '@/lib/database.types'
import type { PreparedImage } from '@/lib/gallery/image'
import { DbError, toDbError, unwrap } from './errors'
import { allPages, PAGE_SIZE, pageRange, type PageOpts } from './paging'
import type { Db } from './types'

type Tables = Database['public']['Tables']
export type GalleryAlbum = Tables['gallery_albums']['Row']
export type GalleryPhoto = Tables['gallery_photos']['Row']
export type PublicGalleryPhoto = Pick<GalleryPhoto, 'id' | 'album_id' | 'alt_text' | 'caption' | 'sort_order' | 'width' | 'height'>
export type GalleryTag = { photo_id: string; player_id: string; is_cleared: boolean }
export type AlbumInput = { id?: string | null; title: string; description?: string | null; event_date?: string | null; match_id?: string | null; is_published: boolean }
export type AlbumSummary = { album: GalleryAlbum; photoCount: number; coverPhotoId: string | null }

export const GALLERY_BUCKET = 'gallery'

export type GallerySize = 'full' | 'thumb'

/** Storage object path: <album>/<photo>.jpg (full) or <album>/<photo>-thumb.jpg. The policy keys off this shape. */
export function galleryObjectPath(albumId: string, photoId: string, size: GallerySize): string {
  return `${albumId}/${photoId}${size === 'thumb' ? '-thumb' : ''}.jpg`
}

/** The app serves images itself (the bucket is private): this route reads the object with the visitor's own session. */
export function galleryImageUrl(albumId: string, photoId: string, size: GallerySize): string {
  return `/gallery/img/${albumId}/${photoId}${size === 'thumb' ? '-thumb' : ''}.jpg`
}

const PUBLIC_PHOTO_COLUMNS = 'id, album_id, alt_text, caption, sort_order, width, height'

// ── public reads (the visibility rule is applied by the database) ──────────────────────────────────

/** Published albums that have at least one photo the public may see, newest first, with a photo count and cover. */
export async function listPublicAlbums(db: Db, opts?: PageOpts): Promise<AlbumSummary[]> {
  const [a, b] = pageRange(opts)
  const albums = unwrap(await db.from('gallery_albums').select('*').eq('is_published', true)
    .order('event_date', { ascending: false }).order('id').range(a, b))
  if (albums.length === 0) return []
  const ids = albums.map((x) => x.id)
  const photos = await allPages(async (n) => {
    const [from, to] = pageRange({ page: n })
    return unwrap(await db.from('public_gallery_photos').select('id, album_id, sort_order').in('album_id', ids)
      .order('album_id').order('sort_order').order('id').range(from, to))
  }, PAGE_SIZE, 100)
  return albums.flatMap((album) => {
    const mine = photos.filter((p) => p.album_id === album.id)
    return mine.length ? [{ album, photoCount: mine.length, coverPhotoId: mine[0].id }] : []
  })
}

export async function getPublicAlbum(db: Db, id: string): Promise<GalleryAlbum | null> {
  return unwrap(await db.from('gallery_albums').select('*').eq('id', id).eq('is_published', true).maybeSingle())
}

/** The photos of a published album the public may see, in order, each with the names of the people tagged in it. */
export async function listPublicPhotos(db: Db, albumId: string): Promise<(PublicGalleryPhoto & { people: string[] })[]> {
  const photos = await allPages(async (n) => {
    const [from, to] = pageRange({ page: n })
    return unwrap(await db.from('public_gallery_photos').select(PUBLIC_PHOTO_COLUMNS).eq('album_id', albumId)
      .order('sort_order').order('id').range(from, to))
  }, PAGE_SIZE, 20) as PublicGalleryPhoto[]
  const people = await allPages(async (n) => {
    const [from, to] = pageRange({ page: n })
    return unwrap(await db.from('public_gallery_people').select('photo_id, display_name').eq('album_id', albumId)
      .order('photo_id').order('display_name').range(from, to))
  }, PAGE_SIZE, 50)
  const byPhoto = new Map<string, string[]>()
  for (const p of people) if (p.photo_id && p.display_name) byPhoto.set(p.photo_id, [...(byPhoto.get(p.photo_id) ?? []), p.display_name])
  return photos.map((p) => ({ ...p, people: byPhoto.get(p.id) ?? [] }))
}

/** Published albums linked to a match that have something to show (for the match page's "Photos" link). */
export async function listPublicAlbumsForMatch(db: Db, matchId: string): Promise<AlbumSummary[]> {
  const albums = unwrap(await db.from('gallery_albums').select('*').eq('match_id', matchId).eq('is_published', true).order('event_date').limit(10))
  if (albums.length === 0) return []
  const photos = unwrap(await db.from('public_gallery_photos').select('id, album_id').in('album_id', albums.map((a) => a.id))
    .order('sort_order').range(0, 999))
  return albums.flatMap((album) => {
    const mine = photos.filter((p) => p.album_id === album.id)
    return mine.length ? [{ album, photoCount: mine.length, coverPhotoId: mine[0].id }] : []
  })
}

// ── staff reads ─────────────────────────────────────────────────────────────────────────────────────

export async function listAlbumsAdmin(db: Db, opts?: PageOpts): Promise<(GalleryAlbum & { photoCount: number; publishedCount: number })[]> {
  const [a, b] = pageRange(opts)
  const albums = unwrap(await db.from('gallery_albums').select('*').order('event_date', { ascending: false }).order('id').range(a, b))
  if (albums.length === 0) return []
  const photos = await allPages(async (n) => {
    const [from, to] = pageRange({ page: n })
    return unwrap(await db.from('gallery_photos').select('id, album_id, is_published').in('album_id', albums.map((x) => x.id))
      .order('id').range(from, to))
  }, PAGE_SIZE, 100)
  return albums.map((album) => {
    const mine = photos.filter((p) => p.album_id === album.id)
    return { ...album, photoCount: mine.length, publishedCount: mine.filter((p) => p.is_published).length }
  })
}

export async function getAlbumAdmin(db: Db, id: string): Promise<GalleryAlbum | null> {
  return unwrap(await db.from('gallery_albums').select('*').eq('id', id).maybeSingle())
}

export async function listPhotosAdmin(db: Db, albumId: string): Promise<GalleryPhoto[]> {
  return allPages(async (n) => {
    const [from, to] = pageRange({ page: n })
    return unwrap(await db.from('gallery_photos').select('*').eq('album_id', albumId).order('sort_order').order('id').range(from, to))
  }, PAGE_SIZE, 30)
}

/** Every tag in an album, with whether that player is currently cleared (photo consent) to appear publicly. */
export async function listAlbumTags(db: Db, albumId: string): Promise<GalleryTag[]> {
  const rows = await allPages(async (n) => {
    const [from, to] = pageRange({ page: n }, 500)
    return unwrap(await db.from('gallery_tag_status').select('photo_id, player_id, is_cleared').eq('album_id', albumId)
      .order('photo_id').order('player_id').range(from, to))
  }, 500, 40)
  return rows.map((r) => ({ photo_id: r.photo_id as string, player_id: r.player_id as string, is_cleared: r.is_cleared === true }))
}

// ── writes (RPCs; files go to the private bucket) ──────────────────────────────────────────────────

export async function saveAlbum(db: Db, input: AlbumInput): Promise<string> {
  return unwrap(await db.rpc('save_gallery_album', {
    album_id: (input.id ?? null) as string, title: input.title, description: (input.description ?? null) as string,
    event_date: (input.event_date ?? null) as string, match_id: (input.match_id ?? null) as string, is_published: input.is_published,
  }))
}

async function removeObjects(db: Db, paths: string[]): Promise<void> {
  if (paths.length === 0) return
  const { error } = await db.storage.from(GALLERY_BUCKET).remove(paths)
  if (error) throw toDbError(error)
}

/** Deletes the album (and, through the database, its photos and tags), then its files. */
export async function deleteAlbum(db: Db, albumId: string): Promise<void> {
  const photos = await listPhotosAdmin(db, albumId)
  unwrap(await db.rpc('delete_gallery_album', { album_id: albumId }))
  await removeObjects(db, photos.flatMap((p) => [galleryObjectPath(albumId, p.id, 'full'), galleryObjectPath(albumId, p.id, 'thumb')]))
}

/** Uploads both files, then registers the photo as a draft. A failure removes what was uploaded. */
export async function uploadPhoto(db: Db, albumId: string, img: PreparedImage, altText: string, caption?: string): Promise<string> {
  const photoId = crypto.randomUUID()
  const full = galleryObjectPath(albumId, photoId, 'full')
  const thumb = galleryObjectPath(albumId, photoId, 'thumb')
  const bucket = db.storage.from(GALLERY_BUCKET)
  try {
    for (const [path, blob] of [[full, img.full], [thumb, img.thumb]] as const) {
      const { error } = await bucket.upload(path, blob, { contentType: 'image/jpeg', cacheControl: '3600' })
      if (error) throw toDbError(error)
    }
    unwrap(await db.rpc('add_gallery_photo', {
      photo_id: photoId, album_id: albumId, alt_text: altText, caption: (caption ?? null) as string, width: img.width, height: img.height,
    }))
  } catch (e) {
    await bucket.remove([full, thumb]).catch(() => undefined)
    throw e instanceof DbError ? e : toDbError(e)
  }
  return photoId
}

export async function updatePhoto(db: Db, photoId: string, altText: string, caption: string | null, playerIds: string[]): Promise<void> {
  unwrap(await db.rpc('update_gallery_photo', { photo_id: photoId, alt_text: altText, caption: caption as string, player_ids: playerIds }))
}

/** Publishes or unpublishes photos; returns how many changed. */
export async function setPhotosPublished(db: Db, photoIds: string[], published: boolean): Promise<number> {
  return unwrap(await db.rpc('set_gallery_photos_published', { photo_ids: photoIds, published }))
}

export async function reorderPhotos(db: Db, albumId: string, photoIds: string[]): Promise<void> {
  unwrap(await db.rpc('reorder_gallery_photos', { album_id: albumId, photo_ids: photoIds }))
}

export async function deletePhoto(db: Db, albumId: string, photoId: string): Promise<void> {
  unwrap(await db.rpc('delete_gallery_photo', { photo_id: photoId }))
  await removeObjects(db, [galleryObjectPath(albumId, photoId, 'full'), galleryObjectPath(albumId, photoId, 'thumb')])
}
