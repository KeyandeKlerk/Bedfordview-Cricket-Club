'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { createBrowserDb } from '@/lib/supabase/browser'
import { getInningsStates, getMatch, getScorecard } from '@/lib/db/cricket'
import { matchOutcome } from '@/lib/matches-list'
import { resultShareText, oversText, type ShareInnings } from '@/lib/share/text'
import { useClub } from '@/components/layout/SessionProvider'
import Badge from '@/components/ui/Badge'
import ShareLinks from '@/components/share/ShareLinks'
import { useOrigin } from '@/components/share/useOrigin'
import st from './finish.module.css'

type Side = 'home' | 'away'

interface Props {
  matchId: string
  matchDate?: string
  ourSide: Side
  ourName: string
  oppName: string
  status: 'completed' | 'abandoned'
  /** The server's result line (complete_match), when known. */
  resultText: string | null
  /** Why it was abandoned (abandon_match), shown as "Abandoned · {reason}". */
  abandonReason?: string | null
}

type Summary = {
  outcome: ReturnType<typeof matchOutcome>
  resultText: string | null
  innings: ShareInnings[]
  topBat: string | null
  topBowl: string | null
}

/**
 * Match finished (redesign §6.8, B6): after complete_match and after abandon_match. A result badge (from the
 * structured result, never parsed), the result line, both totals, top bat and top bowler, then Share result and Done.
 * Everything beyond the result line is read once from the server; offline the screen shows what it already knows.
 */
export default function MatchFinished({ matchId, matchDate, ourSide, ourName, oppName, status, resultText, abandonReason }: Props) {
  const club = useClub()
  const origin = useOrigin()
  const [summary, setSummary] = useState<Summary | null>(null)

  useEffect(() => {
    let cancelled = false
    const db = createBrowserDb()
    Promise.all([getMatch(db, matchId), getInningsStates(db, matchId), getScorecard(db, matchId)])
      .then(([m, states, card]) => {
        if (cancelled) return
        const bat = [...card.batting].filter(b => (b.runs ?? 0) > 0).sort((a, b) => (b.runs ?? 0) - (a.runs ?? 0) || (a.balls_faced ?? 0) - (b.balls_faced ?? 0))[0]
        const bowl = [...card.bowling].filter(b => (b.wickets ?? 0) > 0)
          .sort((a, b) => (b.wickets ?? 0) - (a.wickets ?? 0) || (a.runs_conceded ?? 0) - (b.runs_conceded ?? 0))[0]
        const nameOf = (r: { player_name: string | null; opposition_name: string }) => r.player_name ?? r.opposition_name
        setSummary({
          outcome: matchOutcome(m),
          resultText: m.result_text,
          innings: states.filter(s => s.batting_side).map(s => ({
            side: s.batting_side as Side, runs: s.total_runs ?? 0, wickets: s.wickets ?? 0, balls: s.legal_balls ?? 0,
          })),
          topBat: bat ? `${nameOf(bat)} ${bat.runs}${bat.not_out ? '*' : ''} (${bat.balls_faced ?? 0})` : null,
          topBowl: bowl ? `${nameOf(bowl)} ${bowl.wickets}/${bowl.runs_conceded ?? 0}` : null,
        })
      })
      .catch(() => { /* offline or refused: the screen keeps what it knows */ })
    return () => { cancelled = true }
  }, [matchId, status])

  const abandoned = status === 'abandoned'
  const outcome = summary?.outcome ?? (abandoned ? { word: 'Abandoned', tone: 'neutral' as const } : null)
  const line = abandoned
    ? `Abandoned${abandonReason ? ` · ${abandonReason}` : ''}`
    : summary?.resultText ?? resultText
  const sideName = (s: Side) => (s === ourSide ? ourName : oppName)
  const share = resultShareText({
    id: matchId, match_date: matchDate ?? '', opponent: oppName, resultText: abandoned ? line : (summary?.resultText ?? resultText), ourSide,
  }, summary?.innings ?? [], { clubShortName: club.shortName, siteOrigin: origin, timezone: club.timezone })

  return (
    <main className={st.screen} aria-labelledby="finished-title">
      <h1 id="finished-title" className={st.h1}>{abandoned ? 'Match abandoned' : 'Match finished'}</h1>
      <section className={st.card} aria-label="Result">
        {outcome && <Badge tone={outcome.tone}>{outcome.word}</Badge>}
        {line && <p className={st.line} data-testid="finished-result">{line}</p>}
        {summary && summary.innings.length > 0 && (
          <ul className={st.totals}>
            {summary.innings.map(i => (
              <li key={i.side}>
                <span>{sideName(i.side)}</span>
                <b>{i.runs}/{i.wickets} <small>({oversText(i.balls)} ov)</small></b>
              </li>
            ))}
          </ul>
        )}
        {(summary?.topBat || summary?.topBowl) && (
          <dl className={st.tops}>
            {summary.topBat && <><dt>Top bat</dt><dd>{summary.topBat}</dd></>}
            {summary.topBowl && <><dt>Top bowler</dt><dd>{summary.topBowl}</dd></>}
          </dl>
        )}
        <p className={st.note}>The result is on the website.</p>
      </section>

      <div className={st.share}>
        <ShareLinks text={share} title={`${ourName} v ${oppName}`} label="Share result" />
      </div>
      <Link href="/admin/matches" className={st.done}>Done</Link>
      <Link href={`/matches/${matchId}`} className={st.quiet}>See the scorecard</Link>
    </main>
  )
}
