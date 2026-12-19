import Link from 'next/link'
import { createServerDb } from '@/lib/supabase/server'
import { galleryImageUrl, listPublicAlbums } from '@/lib/db/gallery'
import { getWords } from '@/lib/wording-server'

export const dynamic = 'force-dynamic'

const formatDate = (d: string) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString('en-ZA', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

/** The Photos view of /news (was /gallery): published albums with something visible. */
export default async function PhotosContent({ viewSwitch }: { viewSwitch: React.ReactNode }) {
  const w = await getWords()
  const db = await createServerDb()
  const albums = await listPublicAlbums(db).catch(() => [])

  return (
    <>
      <style>{`
        .page-hero { padding: calc(var(--nav-h) + 60px) 0 40px; text-align: center; }
        .page-hero h1 { font-family: 'Syne', sans-serif; font-size: clamp(40px, 7vw, 72px); font-weight: 800; color: rgb(var(--c-ink-strong));
          letter-spacing: -0.03em; margin: 12px 0 16px; }
        .page-hero-sub { font-family: 'Outfit', sans-serif; font-size: 17px; color: rgb(var(--c-ink-soft) / calc(0.6 * var(--ink-k))); max-width: 480px;
          margin: 0 auto; line-height: 1.65; }
        @media (max-width: 768px) { .page-hero { padding-top: calc(var(--nav-h) + 36px); } .page-hero-sub { font-size: 15px; } }
        .ga-grid { display: grid; grid-template-columns: 1fr; gap: 16px; padding: 8px 0 80px; list-style: none; margin: 0; }
        @media (min-width: 560px) { .ga-grid { grid-template-columns: repeat(2, 1fr); } }
        @media (min-width: 900px) { .ga-grid { grid-template-columns: repeat(3, 1fr); } }
        .ga-card { display: block; border: 1px solid rgb(var(--c-blue-mid) / 0.15); border-radius: 14px; overflow: hidden;
          background: var(--surface); color: inherit; text-decoration: none; transition: border-color 0.2s, transform 0.2s; }
        .ga-card:hover, .ga-card:focus-visible { border-color: rgb(var(--c-blue-bright) / 0.5); transform: translateY(-2px); }
        .ga-cover { aspect-ratio: 4 / 3; background: rgb(var(--c-hero-1)); }
        .ga-cover img { width: 100%; height: 100%; object-fit: cover; display: block; }
        .ga-body { padding: 14px 16px 16px; }
        .ga-title { font-family: 'Syne', sans-serif; font-size: 17px; font-weight: 800; color: rgb(var(--c-ink)); margin: 0 0 4px; }
        .ga-meta { font-family: 'Outfit', sans-serif; font-size: 13px; color: rgb(var(--c-ink-soft) / calc(0.65 * var(--ink-k))); margin: 0; }
        .ga-empty { text-align: center; color: rgb(var(--c-ink-soft) / calc(0.6 * var(--ink-k))); padding: 40px 0 100px; }
      `}</style>

      <div className="page-hero">
        <div className="container">
          <div className="section-label">{w.Org} Photos</div>
          <h1>Photos</h1>
          <p className="page-hero-sub">Moments from the field, training ground, and {w.org} events.</p>
        </div>
      </div>

      <div className="container">
        {viewSwitch}
        {albums.length === 0 ? (
          <p className="ga-empty">No photos have been published yet. Check back after the next match day.</p>
        ) : (
          <ul className="ga-grid">
            {albums.map(({ album, photoCount, coverPhotoId }) => (
              <li key={album.id}>
                <Link href={`/news/photos/${album.id}`} className="ga-card">
                  <div className="ga-cover">
                    {coverPhotoId && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={galleryImageUrl(album.id, coverPhotoId, 'thumb')} alt="" loading="lazy" />
                    )}
                  </div>
                  <div className="ga-body">
                    <h2 className="ga-title">{album.title}</h2>
                    <p className="ga-meta">{formatDate(album.event_date)} · {photoCount} photo{photoCount === 1 ? '' : 's'}</p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  )
}
