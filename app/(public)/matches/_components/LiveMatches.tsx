'use client'
import { useCallback, useEffect, useState } from 'react'
import { useClub } from '@/components/layout/SessionProvider'
import { ListGroup, ListRow } from '@/components/ui/ListRow'
import Badge from '@/components/ui/Badge'
import { createBrowserDb } from '@/lib/supabase/browser'
import { listLiveMatches, type LiveMatch } from '@/lib/db/cricket'
import { matchLabel } from '@/lib/cricket/match-label'
import { fixtureTitle, liveScoreLine } from '@/lib/matches-list'
import { updatedAgo } from '@/lib/updated-ago'

/** Matches being scored now, pinned above the list; polled every 30s while the tab is visible (as /live was). */
export default function LiveMatches({ teamId, category }: { teamId: string; category: string }) {
  const club = useClub()
  const [live, setLive] = useState<LiveMatch[]>([])
  const [fetchedAt, setFetchedAt] = useState<Date | null>(null)
  const [now, setNow] = useState(() => new Date())

  const load = useCallback(async () => {
    try {
      setLive(await listLiveMatches(createBrowserDb()))
      setFetchedAt(new Date())
    } catch {
      // keep the last list on a transient error
    }
  }, [])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load; state is set after the awaited fetch
    void load()
    const poll = setInterval(() => { if (document.visibilityState === 'visible') void load() }, 30_000)
    const tick = setInterval(() => setNow(new Date()), 15_000)
    const onVisible = () => { if (document.visibilityState === 'visible') void load() }
    document.addEventListener('visibilitychange', onVisible)
    return () => { clearInterval(poll); clearInterval(tick); document.removeEventListener('visibilitychange', onVisible) }
  }, [load])

  const shown = live.filter(({ match: m }) => (!teamId || m.team.id === teamId) && (!category || m.team.category === category))
  if (shown.length === 0) return null
  return (
    <div style={{ marginBottom: 24 }} data-testid="live-matches">
      <ListGroup heading="Live now">
        {shown.map(({ match: m, innings, inningsRows }) => (
          <ListRow key={m.id} href={`/matches/${m.id}`} title={fixtureTitle(m, club.shortName)}
            detail={[matchLabel(m), liveScoreLine(m, innings, inningsRows, club.shortName)].filter(Boolean).join(' · ')}
            badge={m.status === 'innings_break' ? <Badge tone="neutral">Innings break</Badge> : <Badge tone="live" />} />
        ))}
      </ListGroup>
      {fetchedAt && <p style={{ margin: '8px 0 0', fontSize: 13, color: 'var(--muted)' }}>{updatedAgo(fetchedAt, now)}</p>}
    </div>
  )
}
