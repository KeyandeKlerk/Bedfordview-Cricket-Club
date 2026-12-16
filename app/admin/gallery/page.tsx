'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { createBrowserDb } from '@/lib/supabase/browser'
import { useClubStatus } from '@/components/layout/SessionProvider'
import { READ_ONLY_HINT } from '@/lib/club-status'
import { toDbError } from '@/lib/db/errors'
import { listAlbumsAdmin, saveAlbum, type GalleryAlbum } from '@/lib/db/gallery'

type Row = GalleryAlbum & { photoCount: number; publishedCount: number }

export default function AdminGalleryPage() {
  const router = useRouter()
  const { readOnly } = useClubStatus()
  const [albums, setAlbums] = useState<Row[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [title, setTitle] = useState('')
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    listAlbumsAdmin(createBrowserDb()).then(setAlbums).catch((e) => setError(toDbError(e).message)).finally(() => setLoading(false))
  }, [])

  async function create(e: React.FormEvent) {
    e.preventDefault()
    if (!title.trim()) { setError('Give the album a title.'); return }
    setSaving(true); setError(null)
    try {
      const id = await saveAlbum(createBrowserDb(), { title: title.trim(), event_date: date, is_published: false })
      router.push(`/admin/gallery/${id}`)
    } catch (err) { setError(toDbError(err).message); setSaving(false) }
  }

  return (
    <div style={{ paddingTop: 'var(--nav-h)', minHeight: '100vh', paddingBottom: 80 }}>
      <div className="page-hero">
        <div className="container">
          <div className="section-label">Admin</div>
          <h1>Gallery</h1>
        </div>
      </div>
      <div className="container" style={{ paddingTop: 32, maxWidth: 760 }}>
        <form onSubmit={create} className="card" style={{ padding: 20, marginBottom: 24, display: 'grid', gap: 10 }}>
          <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 16, margin: 0 }}>New album</h2>
          <label>Title
            <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="e.g. Season opener v Wanderers" style={{ width: '100%' }} />
          </label>
          <label>Date
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          {error && <p role="alert" style={{ color: 'var(--red)', fontSize: 13, margin: 0 }}>{error}</p>}
          <div>
            <button className="btn btn-primary" type="submit" disabled={saving || readOnly} title={readOnly ? READ_ONLY_HINT : undefined}>
              {saving ? 'Creating…' : 'Create album'}
            </button>
          </div>
        </form>

        {loading ? <p style={{ color: 'var(--muted)' }}>Loading…</p> : albums.length === 0 ? (
          <p style={{ color: 'var(--muted)', textAlign: 'center', padding: '30px 0' }}>No albums yet.</p>
        ) : (
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 10 }}>
            {albums.map((a) => (
              <li key={a.id}>
                <Link href={`/admin/gallery/${a.id}`} className="card" style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '14px 18px', alignItems: 'center', flexWrap: 'wrap' }}>
                  <span>
                    <strong>{a.title}</strong>
                    <span style={{ color: 'var(--muted)', fontSize: 13, display: 'block' }}>
                      {a.event_date} · {a.photoCount} photo{a.photoCount === 1 ? '' : 's'} ({a.publishedCount} published)
                    </span>
                  </span>
                  <span className={`badge ${a.is_published ? 'badge-blue' : 'badge-muted'}`}>{a.is_published ? 'Published' : 'Draft'}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
