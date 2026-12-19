import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { createServerDb } from '@/lib/supabase/server'
import { getPublicAlbum, listPublicPhotos } from '@/lib/db/gallery'
import { moduleOn } from '@/lib/modules'
import { getEnabledModules } from '@/lib/modules-server'
import GalleryViewer from '@/components/gallery/GalleryViewer'

export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const formatDate = (d: string) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString('en-ZA', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params
  if (!UUID.test(id)) return { title: 'Gallery' }
  const album = await getPublicAlbum(await createServerDb(), id).catch(() => null)
  return { title: album ? `${album.title} · Gallery` : 'Gallery' }
}

export default async function AlbumPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!UUID.test(id)) notFound()
  const db = await createServerDb()
  const album = await getPublicAlbum(db, id)
  if (!album) notFound()
  const photos = await listPublicPhotos(db, id)
  if (photos.length === 0) notFound()

  return (
    <>
      <style>{`
        .al-hero { padding: calc(var(--nav-h) + 40px) 0 24px; }
        .al-crumb { font-size: 13px; margin-bottom: 10px; }
        .al-crumb a { color: rgb(var(--c-sky-soft)); }
        .al-hero h1 { font-family: 'Syne', sans-serif; font-size: clamp(28px, 5vw, 48px); font-weight: 800; color: rgb(var(--c-ink-strong)); margin: 0 0 8px; }
        .al-sub { color: rgb(var(--c-ink-soft) / calc(0.7 * var(--ink-k))); margin: 0 0 6px; }
        .al-desc { color: var(--text); max-width: 640px; line-height: 1.6; margin: 8px 0 0; }
      `}</style>
      <div className="al-hero">
        <div className="container">
          <div className="al-crumb"><Link href="/news?view=photos">Photos</Link> / {album.title}</div>
          <h1>{album.title}</h1>
          <p className="al-sub">
            {formatDate(album.event_date)} · {photos.length} photo{photos.length === 1 ? '' : 's'}
            {album.match_id && moduleOn(await getEnabledModules(), 'matches') && <> · <Link href={`/matches/${album.match_id}`} style={{ color: 'rgb(var(--c-sky-soft))' }}>See the match</Link></>}
          </p>
          {album.description && <p className="al-desc">{album.description}</p>}
        </div>
      </div>
      <div className="container">
        <GalleryViewer photos={photos.map((p) => ({
          id: p.id, albumId: id, alt: p.alt_text, caption: p.caption, people: p.people, width: p.width, height: p.height,
        }))} />
      </div>
    </>
  )
}
