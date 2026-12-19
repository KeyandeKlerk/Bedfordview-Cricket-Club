'use client'
import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { createBrowserDb } from '@/lib/supabase/browser'
import { getMatch } from '@/lib/db/cricket'

/** An upcoming match page turns into the live view once scoring starts: checked every 30s while the tab is visible. */
export default function RefreshOnStart({ matchId }: { matchId: string }) {
  const router = useRouter()
  useEffect(() => {
    const db = createBrowserDb()
    const check = async () => {
      if (document.visibilityState !== 'visible') return
      const m = await getMatch(db, matchId).catch(() => null)
      if (m && m.status !== 'upcoming') router.refresh()
    }
    const t = setInterval(check, 30_000)
    return () => clearInterval(t)
  }, [matchId, router])
  return null
}
