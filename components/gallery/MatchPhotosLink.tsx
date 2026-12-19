'use client'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useModules } from '@/components/layout/SessionProvider'
import { moduleOn } from '@/lib/modules'
import { createBrowserDb } from '@/lib/supabase/browser'
import { listPublicAlbumsForMatch, type AlbumSummary } from '@/lib/db/gallery'

/** "Photos" link on a match page when a published album with visible photos is linked to the match. */
export default function MatchPhotosLink({ matchId }: { matchId: string }) {
  const [albums, setAlbums] = useState<AlbumSummary[]>([])
  const mediaOn = moduleOn(useModules(), 'media')
  useEffect(() => {
    if (!mediaOn) return
    let cancelled = false
    listPublicAlbumsForMatch(createBrowserDb(), matchId).then((a) => { if (!cancelled) setAlbums(a) }).catch(() => undefined)
    return () => { cancelled = true }
  }, [matchId, mediaOn])
  if (!mediaOn || albums.length === 0) return null
  return (
    <div className="no-print" style={{ marginTop: 16, display: 'flex', gap: 10, flexWrap: 'wrap' }} data-testid="match-photos">
      {albums.map((a) => (
        <Link key={a.album.id} href={`/news/photos/${a.album.id}`} className="btn btn-ghost">
          Photos: {a.album.title} ({a.photoCount})
        </Link>
      ))}
    </div>
  )
}
