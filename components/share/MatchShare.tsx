'use client'
import { useEffect, useState } from 'react'
import { createBrowserDb } from '@/lib/supabase/browser'
import { getInningsStates, type LiveInningsState, type MatchWithRefs } from '@/lib/db/cricket'
import { useClub } from '@/components/layout/SessionProvider'
import { resultShareText, type ShareInnings } from '@/lib/share/text'
import FixtureActions from './FixtureActions'
import AnnouncedXi from './AnnouncedXi'
import ShareLinks from './ShareLinks'
import { useOrigin } from './useOrigin'

/** Match page share controls: upcoming = calendar + fixture share + announced team; otherwise score/result share. */
export default function MatchShare({ match, refreshKey }: { match: MatchWithRefs; refreshKey?: unknown }) {
  const club = useClub()
  const origin = useOrigin()
  const [states, setStates] = useState<LiveInningsState[]>([])
  const played = match.status !== 'upcoming' && match.status !== 'cancelled'

  useEffect(() => {
    if (!played) return
    let cancelled = false
    getInningsStates(createBrowserDb(), match.id)
      .then((r) => { if (!cancelled) setStates(r) })
      .catch(() => { if (!cancelled) setStates([]) })
    return () => { cancelled = true }
  }, [match.id, match.status, played, refreshKey])

  if (match.status === 'cancelled') return null
  if (!played) {
    return (
      <div className="no-print">
        <FixtureActions match={match} />
        <div style={{ marginTop: 16 }}>
          <AnnouncedXi match={match} />
        </div>
      </div>
    )
  }
  const innings: ShareInnings[] = states
    .filter((s) => s.batting_side)
    .map((s) => ({ side: s.batting_side as 'home' | 'away', runs: s.total_runs ?? 0, wickets: s.wickets ?? 0, balls: s.legal_balls ?? 0 }))
  const text = resultShareText({
    id: match.id, match_date: match.match_date, opponent: match.opponent?.canonical_name ?? 'Opposition',
    resultText: match.status === 'completed' ? match.result_text : null, ourSide: match.our_team_side,
    ourScore: match.our_score, theirScore: match.their_score,
  }, innings, { clubShortName: club.shortName, siteOrigin: origin, timezone: club.timezone })
  return (
    <div className="no-print" style={{ marginTop: 16 }} data-testid="match-share">
      <ShareLinks
        text={text}
        title={`${club.shortName} vs ${match.opponent?.canonical_name ?? 'Opposition'}`}
        label={match.status === 'completed' ? 'Share result' : 'Share score'}
      />
    </div>
  )
}
