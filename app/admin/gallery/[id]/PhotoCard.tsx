'use client'
import { useState } from 'react'
import { galleryImageUrl, type GalleryPhoto, type GalleryTag } from '@/lib/db/gallery'
import type { Player } from '@/lib/db/people'
import { READ_ONLY_HINT } from '@/lib/club-status'

type Props = {
  photo: GalleryPhoto
  index: number
  count: number
  albumPublished: boolean
  tags: GalleryTag[]
  players: Player[]
  readOnly: boolean
  busy: boolean
  onSave: (photoId: string, alt: string, caption: string | null, playerIds: string[]) => Promise<void>
  onPublish: (photoId: string, published: boolean) => Promise<void>
  onMove: (photoId: string, delta: number) => void
  onDelete: (photoId: string) => void
}

const fullName = (p: Player) => `${p.first_name} ${p.last_name}`

/** One photo in the album manager: description, caption, who is in it, publish state and order. */
export default function PhotoCard({ photo, index, count, albumPublished, tags, players, readOnly, busy, onSave, onPublish, onMove, onDelete }: Props) {
  const saved = tags.map((t) => t.player_id)
  const [alt, setAlt] = useState(photo.alt_text)
  const [caption, setCaption] = useState(photo.caption ?? '')
  const [selected, setSelected] = useState<string[]>(saved)
  const [filter, setFilter] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const byId = new Map(players.map((p) => [p.id, p]))
  const dirty = alt !== photo.alt_text || caption !== (photo.caption ?? '')
    || selected.length !== saved.length || selected.some((id) => !saved.includes(id))
  const blockers = tags.filter((t) => !t.is_cleared).map((t) => (byId.get(t.player_id) ? fullName(byId.get(t.player_id)!) : 'a removed player'))
  const hidden = photo.is_published && albumPublished && blockers.length > 0 && !dirty

  async function save() {
    if (!alt.trim()) { setError('Describe the photo for people using screen readers.'); return }
    setSaving(true); setError(null)
    try { await onSave(photo.id, alt.trim(), caption.trim() || null, selected) } catch (e) { setError(e instanceof Error ? e.message : 'Could not save.') }
    setSaving(false)
  }

  const shown = players
    .filter((p) => !filter.trim() || fullName(p).toLowerCase().includes(filter.trim().toLowerCase()))
    .sort((a, b) => a.first_name.localeCompare(b.first_name) || a.last_name.localeCompare(b.last_name))
  const label = `Photo ${index + 1}`
  const disabledHint = readOnly ? READ_ONLY_HINT : undefined

  return (
    <li className="card" style={{ padding: 14, display: 'grid', gap: 10, gridTemplateColumns: 'minmax(0, 160px) minmax(0, 1fr)' }} data-testid="photo-card">
      <div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={galleryImageUrl(photo.album_id, photo.id, 'thumb')} alt={photo.alt_text} style={{ width: '100%', borderRadius: 8, display: 'block' }} />
        <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
          <button type="button" className="btn btn-ghost" onClick={() => onMove(photo.id, -1)} disabled={readOnly || busy || index === 0}
            aria-label={`Move ${label} earlier`} title={disabledHint} style={{ padding: '4px 10px' }}>↑</button>
          <button type="button" className="btn btn-ghost" onClick={() => onMove(photo.id, 1)} disabled={readOnly || busy || index === count - 1}
            aria-label={`Move ${label} later`} title={disabledHint} style={{ padding: '4px 10px' }}>↓</button>
        </div>
      </div>
      <div style={{ display: 'grid', gap: 8, minWidth: 0 }}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <strong>{label}</strong>
          <span className={`badge ${photo.is_published ? 'badge-blue' : 'badge-muted'}`}>{photo.is_published ? 'Published' : 'Draft'}</span>
          {hidden && <span className="badge badge-gold" role="status">Not shown publicly: no photo consent from {blockers.join(', ')}</span>}
          {photo.is_published && !albumPublished && <span className="badge badge-muted">Album is a draft</span>}
          {tags.length === 0 && <span className="badge badge-muted">No one tagged</span>}
        </div>
        <label>Description (alt text)
          <input value={alt} onChange={(e) => setAlt(e.target.value)} maxLength={300} style={{ width: '100%' }} />
        </label>
        <label>Caption (optional)
          <input value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={300} style={{ width: '100%' }} />
        </label>
        <details>
          <summary>Players in this photo ({selected.length})</summary>
          <div style={{ marginTop: 8, display: 'grid', gap: 6 }}>
            <input type="search" aria-label={`Find a player to tag in ${label}`} placeholder="Find a player" value={filter} onChange={(e) => setFilter(e.target.value)} />
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, maxHeight: 180, overflowY: 'auto', display: 'grid', gap: 2 }}>
              {shown.map((p) => (
                <li key={p.id}>
                  <label style={{ display: 'flex', gap: 8, alignItems: 'center', minHeight: 32 }}>
                    <input type="checkbox" checked={selected.includes(p.id)}
                      onChange={(e) => setSelected((s) => (e.target.checked ? [...s, p.id] : s.filter((x) => x !== p.id)))} />
                    {fullName(p)}{p.is_junior ? ' (junior)' : ''}
                  </label>
                </li>
              ))}
            </ul>
          </div>
        </details>
        {selected.length === 0 && (
          <p style={{ color: 'var(--muted)', fontSize: 12, margin: 0 }}>
            Nobody is tagged, so the club&rsquo;s photo consent rules cannot be checked for this photo. Tag everyone who is recognisable.
          </p>
        )}
        {error && <p role="alert" style={{ color: 'var(--red)', fontSize: 13, margin: 0 }}>{error}</p>}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-primary" onClick={save} disabled={!dirty || saving || readOnly} title={disabledHint}
            aria-label={`Save ${label}`}>{saving ? 'Saving…' : 'Save'}</button>
          <button type="button" className="btn btn-ghost" onClick={() => onPublish(photo.id, !photo.is_published)}
            disabled={readOnly || busy || dirty} title={dirty ? 'Save your changes first' : disabledHint}
            aria-label={`${photo.is_published ? 'Unpublish' : 'Publish'} ${label}`}>{photo.is_published ? 'Unpublish' : 'Publish'}</button>
          <button type="button" className="btn btn-ghost" onClick={() => onDelete(photo.id)} disabled={readOnly || busy} title={disabledHint}
            aria-label={`Delete ${label}`} style={{ color: 'var(--red)' }}>Delete</button>
        </div>
      </div>
    </li>
  )
}
