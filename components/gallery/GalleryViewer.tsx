'use client'
import { useCallback, useEffect, useState } from 'react'
import DialogFrame from '@/components/ui/DialogFrame'
import { galleryImageUrl } from '@/lib/db/gallery'

export type ViewerPhoto = { id: string; albumId: string; alt: string; caption: string | null; people: string[]; width: number; height: number }

/** The album's photo grid and its lightbox: arrow keys move, Escape closes, focus returns to the thumbnail. */
export default function GalleryViewer({ photos }: { photos: ViewerPhoto[] }) {
  const [open, setOpen] = useState<number | null>(null)
  const step = useCallback((d: number) => setOpen((i) => (i === null ? i : (i + d + photos.length) % photos.length)), [photos.length])
  const current = open === null ? null : photos[open]
  const isOpen = open !== null

  useEffect(() => {
    if (!isOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') { e.preventDefault(); step(1) }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1) }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [isOpen, step])

  return (
    <>
      <style>{`
        .gv-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; padding: 8px 0 80px; list-style: none; margin: 0; }
        @media (min-width: 640px) { .gv-grid { grid-template-columns: repeat(3, 1fr); gap: 14px; } }
        @media (min-width: 900px) { .gv-grid { grid-template-columns: repeat(4, 1fr); } }
        .gv-thumb { display: block; width: 100%; padding: 0; border: 1px solid rgb(var(--c-blue-mid) / 0.18); border-radius: 12px;
          overflow: hidden; background: var(--surface); cursor: pointer; position: relative; aspect-ratio: 4 / 3; }
        .gv-thumb:hover, .gv-thumb:focus-visible { border-color: rgb(var(--c-blue-bright) / 0.6); }
        .gv-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
        .gv-overlay { position: fixed; inset: 0; z-index: 1000; background: rgba(2,6,16,0.94); display: flex; flex-direction: column;
          align-items: center; justify-content: center; padding: 12px; outline: none; }
        .gv-stage { position: relative; flex: 1; min-height: 0; width: 100%; display: flex; align-items: center; justify-content: center; }
        .gv-stage img { max-width: 100%; max-height: 100%; object-fit: contain; border-radius: 8px; }
        .gv-nav { position: absolute; top: 50%; transform: translateY(-50%); width: 48px; height: 48px; border-radius: 50%;
          border: 1px solid var(--border); background: rgba(5,12,26,0.8); color: #fff; font-size: 22px; cursor: pointer; }
        .gv-prev { left: 4px; } .gv-next { right: 4px; }
        .gv-close { position: absolute; top: 8px; right: 8px; z-index: 2; min-height: 44px; min-width: 44px; }
        .gv-meta { width: 100%; max-width: 900px; padding: 12px 56px 4px; text-align: center; color: var(--text); }
        .gv-caption { font-size: 15px; margin: 0 0 4px; }
        .gv-people { font-size: 13px; color: rgba(147,197,253,0.75); margin: 0; }
        .gv-count { font-size: 12px; color: rgba(147,197,253,0.6); margin: 4px 0 0; }
      `}</style>
      <ul className="gv-grid">
        {photos.map((p, i) => (
          <li key={p.id}>
            <button type="button" className="gv-thumb" onClick={() => setOpen(i)} aria-label={`Open photo ${i + 1} of ${photos.length}: ${p.alt}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={galleryImageUrl(p.albumId, p.id, 'thumb')} alt="" loading="lazy" width={p.width} height={p.height} />
            </button>
          </li>
        ))}
      </ul>
      {current && (
        <DialogFrame label={`Photo ${open! + 1} of ${photos.length}`} onClose={() => setOpen(null)} className="gv-overlay always-dark"
        >
          <>
            <button type="button" className="btn btn-ghost gv-close" onClick={() => setOpen(null)}>Close</button>
            <div className="gv-stage">
              {photos.length > 1 && <button type="button" className="gv-nav gv-prev" onClick={() => step(-1)} aria-label="Previous photo">‹</button>}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img key={current.id} src={galleryImageUrl(current.albumId, current.id, 'full')} alt={current.alt} />
              {photos.length > 1 && <button type="button" className="gv-nav gv-next" onClick={() => step(1)} aria-label="Next photo">›</button>}
            </div>
            <div className="gv-meta">
              {current.caption && <p className="gv-caption">{current.caption}</p>}
              {current.people.length > 0 && <p className="gv-people">In this photo: {current.people.join(', ')}</p>}
              <p className="gv-count" aria-live="polite">{open! + 1} / {photos.length}</p>
            </div>
          </>
        </DialogFrame>
      )}
    </>
  )
}
