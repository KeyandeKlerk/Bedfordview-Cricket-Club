'use client'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'
import { createBrowserDb } from '@/lib/supabase/browser'
import { useClubStatus } from '@/components/layout/SessionProvider'
import { useConfirm } from '@/components/ui/ConfirmDialog'
import { READ_ONLY_HINT } from '@/lib/club-status'
import { toDbError } from '@/lib/db/errors'
import {
  deleteAlbum, deletePhoto, getAlbumAdmin, listAlbumTags, listPhotosAdmin, reorderPhotos, saveAlbum, setPhotosPublished,
  updatePhoto, uploadPhoto, type GalleryAlbum, type GalleryPhoto, type GalleryTag,
} from '@/lib/db/gallery'
import { allPages, PAGE_SIZE } from '@/lib/db/paging'
import { listPlayersAdmin, type Player } from '@/lib/db/people'
import { listMatchesAdmin, type MatchWithRefs } from '@/lib/db/cricket'
import { GALLERY_ACCEPT, altFromFileName, prepareGalleryImage, validateGalleryFile } from '@/lib/gallery/image'
import PhotoCard from './PhotoCard'

export default function AdminAlbumPage() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const { readOnly } = useClubStatus()
  const [confirmDialog, confirm] = useConfirm()
  const [album, setAlbum] = useState<GalleryAlbum | null>(null)
  const [photos, setPhotos] = useState<GalleryPhoto[]>([])
  const [tags, setTags] = useState<GalleryTag[]>([])
  const [players, setPlayers] = useState<Player[]>([])
  const [matches, setMatches] = useState<MatchWithRefs[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<string | null>(null)
  const [form, setForm] = useState({ title: '', description: '', event_date: '', match_id: '' })

  const fetchAlbum = useCallback(async () => {
    const db = createBrowserDb()
    const [a, p, t] = await Promise.all([getAlbumAdmin(db, id), listPhotosAdmin(db, id), listAlbumTags(db, id)])
    return { a, p, t }
  }, [id])
  const apply = useCallback(({ a, p, t }: { a: GalleryAlbum | null; p: GalleryPhoto[]; t: GalleryTag[] }) => {
    setAlbum(a); setPhotos(p); setTags(t)
    if (a) setForm({ title: a.title, description: a.description ?? '', event_date: a.event_date, match_id: a.match_id ?? '' })
  }, [])
  const reload = useCallback(async () => apply(await fetchAlbum()), [apply, fetchAlbum])

  useEffect(() => {
    const db = createBrowserDb()
    Promise.all([
      fetchAlbum().then(apply),
      allPages((n) => listPlayersAdmin(db, { page: n, status: 'active' }), PAGE_SIZE, 60).then(setPlayers),
      listMatchesAdmin(db).then(setMatches),
    ]).catch((e) => setError(toDbError(e).message)).finally(() => setLoading(false))
  }, [fetchAlbum, apply])

  async function run(fn: () => Promise<void>) {
    setBusy(true); setError(null); setNotice(null)
    try { await fn() } catch (e) { setError(toDbError(e).message) }
    setBusy(false)
  }

  const saveDetails = (e: React.FormEvent) => { e.preventDefault(); return run(async () => {
    await saveAlbum(createBrowserDb(), { id, title: form.title, description: form.description, event_date: form.event_date,
      match_id: form.match_id || null, is_published: album!.is_published })
    await reload(); setNotice('Album saved.')
  }) }

  const togglePublished = () => run(async () => {
    await saveAlbum(createBrowserDb(), { id, title: album!.title, description: album!.description, event_date: album!.event_date,
      match_id: album!.match_id, is_published: !album!.is_published })
    await reload()
  })

  async function removeAlbum() {
    if (!(await confirm({ message: `Delete the album "${album?.title}" and all ${photos.length} of its photos? This cannot be undone.`, confirmLabel: 'Delete album', danger: true }))) return
    await run(async () => { await deleteAlbum(createBrowserDb(), id); router.push('/admin/gallery') })
  }

  async function onFiles(files: FileList | null) {
    if (!files || files.length === 0 || !album) return
    const list = Array.from(files)
    setBusy(true); setError(null); setNotice(null)
    const db = createBrowserDb()
    const problems: string[] = []
    let done = 0
    for (const [i, file] of list.entries()) {
      setProgress(`Uploading ${i + 1} of ${list.length}…`)
      const bad = validateGalleryFile(file)
      if (bad) { problems.push(`${file.name}: ${bad}`); continue }
      try {
        const img = await prepareGalleryImage(file)
        await uploadPhoto(db, id, img, altFromFileName(file.name) || album.title)
        done++
      } catch (e) { problems.push(`${file.name}: ${e instanceof Error ? e.message : 'failed'}`) }
    }
    setProgress(null)
    await reload().catch(() => undefined)
    if (done) setNotice(`${done} photo${done === 1 ? '' : 's'} uploaded as drafts. Describe them, tag the players in them, then publish.`)
    if (problems.length) setError(problems.join(' '))
    setBusy(false)
  }

  const onSave = async (photoId: string, alt: string, caption: string | null, playerIds: string[]) => {
    await updatePhoto(createBrowserDb(), photoId, alt, caption, playerIds)
    await reload()
  }
  const onPublish = (photoId: string, published: boolean) => run(async () => {
    await setPhotosPublished(createBrowserDb(), [photoId], published); await reload()
  })
  const onMove = (photoId: string, delta: number) => run(async () => {
    const order = photos.map((p) => p.id)
    const i = order.indexOf(photoId)
    const j = i + delta
    if (i < 0 || j < 0 || j >= order.length) return
    ;[order[i], order[j]] = [order[j], order[i]]
    await reorderPhotos(createBrowserDb(), id, order); await reload()
  })
  async function onDelete(photoId: string) {
    if (!(await confirm({ message: 'Delete this photo? This cannot be undone.', confirmLabel: 'Delete photo', danger: true }))) return
    await run(async () => { await deletePhoto(createBrowserDb(), id, photoId); await reload() })
  }
  const publishAll = (published: boolean) => run(async () => {
    const n = await setPhotosPublished(createBrowserDb(), photos.filter((p) => p.is_published !== published).map((p) => p.id), published)
    await reload(); setNotice(`${n} photo${n === 1 ? '' : 's'} ${published ? 'published' : 'unpublished'}.`)
  })

  if (loading) return <div className="container" style={{ paddingTop: 'calc(var(--nav-h) + 40px)', color: 'var(--muted)' }}>Loading…</div>
  if (!album) return <div className="container" style={{ paddingTop: 'calc(var(--nav-h) + 40px)' }}>Album not found. <Link href="/admin/gallery">Back to the gallery</Link></div>

  const hint = readOnly ? READ_ONLY_HINT : undefined
  return (
    <div style={{ paddingTop: 'var(--nav-h)', minHeight: '100vh', paddingBottom: 80 }}>
      {confirmDialog}
      <div className="page-hero">
        <div className="container">
          <div className="section-label"><Link href="/admin/gallery">Gallery</Link></div>
          <h1>{album.title}</h1>
        </div>
      </div>
      <div className="container" style={{ paddingTop: 24, maxWidth: 900, display: 'grid', gap: 20 }}>
        <form onSubmit={saveDetails} className="card" style={{ padding: 20, display: 'grid', gap: 10 }}>
          <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 16, margin: 0 }}>Album details</h2>
          <label>Title<input value={form.title} maxLength={120} onChange={(e) => setForm({ ...form, title: e.target.value })} style={{ width: '100%' }} /></label>
          <label>Date<input type="date" value={form.event_date} onChange={(e) => setForm({ ...form, event_date: e.target.value })} /></label>
          <label>Match (optional: adds a Photos link on the match page)
            <select value={form.match_id} onChange={(e) => setForm({ ...form, match_id: e.target.value })} style={{ width: '100%' }}>
              <option value="">No match</option>
              {matches.map((m) => <option key={m.id} value={m.id}>{m.match_date} vs {m.opponent?.canonical_name ?? 'Opposition'}</option>)}
            </select>
          </label>
          <label>Description (optional)<textarea value={form.description} rows={2} maxLength={1000} onChange={(e) => setForm({ ...form, description: e.target.value })} style={{ width: '100%' }} /></label>
          <p style={{ color: 'var(--muted)', fontSize: 12, margin: 0 }}>
            Captions and descriptions are shown to everyone: do not type the names of juniors there. Tag them instead, and the junior display setting is applied.
          </p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="btn btn-primary" type="submit" disabled={busy || readOnly} title={hint}>Save details</button>
            <button className="btn btn-ghost" type="button" onClick={togglePublished} disabled={busy || readOnly} title={hint}>
              {album.is_published ? 'Unpublish album' : 'Publish album'}
            </button>
            <span className={`badge ${album.is_published ? 'badge-blue' : 'badge-muted'}`} style={{ alignSelf: 'center' }}>{album.is_published ? 'Album published' : 'Album is a draft'}</span>
            <button className="btn btn-ghost" type="button" onClick={removeAlbum} disabled={busy || readOnly} title={hint} style={{ color: 'var(--red)', marginLeft: 'auto' }}>Delete album</button>
          </div>
        </form>

        <div className="card" style={{ padding: 20, display: 'grid', gap: 10 }}>
          <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 16, margin: 0 }}>Add photos</h2>
          <p style={{ color: 'var(--muted)', fontSize: 13, margin: 0 }}>
            Photos are resized and uploaded as drafts. <strong>Tag every recognisable player</strong> before you publish: a photo is only shown publicly when everyone tagged has given photo consent
            (a parent or guardian for juniors). Photos with nobody tagged are shown on your say-so, so make sure you have permission to share them.
          </p>
          <label>Choose photos (JPEG, PNG or WebP)
            <input type="file" accept={GALLERY_ACCEPT} multiple disabled={busy || readOnly} title={hint} onChange={(e) => { void onFiles(e.target.files); e.target.value = '' }} />
          </label>
          {progress && <p role="status" style={{ margin: 0 }}>{progress}</p>}
        </div>

        {error && <p role="alert" style={{ color: 'var(--red)', margin: 0 }}>{error}</p>}
        {notice && <p role="status" style={{ color: 'rgb(var(--c-sky-soft))', margin: 0 }}>{notice}</p>}

        {photos.length > 0 && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 16, margin: 0, marginRight: 'auto' }}>Photos ({photos.length})</h2>
            <button className="btn btn-ghost" type="button" onClick={() => publishAll(true)} disabled={busy || readOnly} title={hint}>Publish all</button>
            <button className="btn btn-ghost" type="button" onClick={() => publishAll(false)} disabled={busy || readOnly} title={hint}>Unpublish all</button>
          </div>
        )}
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 12 }}>
          {photos.map((p, i) => (
            <PhotoCard key={`${p.id}:${p.updated_at}`} photo={p} index={i} count={photos.length} albumPublished={album.is_published}
              tags={tags.filter((t) => t.photo_id === p.id)} players={players} readOnly={readOnly} busy={busy}
              onSave={onSave} onPublish={onPublish} onMove={onMove} onDelete={onDelete} />
          ))}
        </ul>
      </div>
    </div>
  )
}
