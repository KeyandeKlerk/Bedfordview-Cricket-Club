'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useParams } from 'next/navigation'
import { createBrowserDb } from '@/lib/supabase/browser'
import {
  getAllMatchBalls, getInningsStates, getMatch, getScorecard, subscribeMatch,
  type BallPublic, type LiveInningsState, type MatchWithRefs, type Scorecard,
} from '@/lib/db/cricket'
import type { BallEvent } from '@/lib/cricket/types'
import { computeInningsState } from '@/lib/cricket/engine'
import { inningsBreakTarget, pickActiveInnings } from '@/lib/cricket/publicInnings'
import { ballLabels, publicBallText } from '@/lib/cricket/commentary'
import OverDots from '@/components/scorer/OverDots'
import { useClub } from '@/components/layout/SessionProvider'
import MatchHeader from '@/components/match/MatchHeader'
import Badge from '@/components/ui/Badge'
import Button from '@/components/ui/Button'
import { matchLabel } from '@/lib/cricket/match-label'
import { sideNames, sideScores } from '@/lib/match-header'
import { updatedAgo } from '@/lib/updated-ago'
import MatchShare from '@/components/share/MatchShare'
import MatchPhotosLink from '@/components/gallery/MatchPhotosLink'

const POLL_MS = 15_000

export default function LiveMatchView() {
  const { id: matchId } = useParams<{ id: string }>()
  const club = useClub()

  const [match, setMatch]       = useState<MatchWithRefs | null>(null)
  const [card, setCard]         = useState<Scorecard | null>(null)
  const [balls, setBalls]       = useState<BallPublic[]>([])
  const [states, setStates]     = useState<LiveInningsState[]>([])
  const [fetchedAt, setFetchedAt] = useState<Date | null>(null)
  const [now, setNow]           = useState(() => new Date())
  const [loading, setLoading]   = useState(true)
  const [selectedId, setSelectedId] = useState<string | null>(null) // null = follow the active innings
  const selectedRef = useRef<string | null>(null)
  const requestRef = useRef(0)

  const refetch = useCallback(async () => {
    const seq = ++requestRef.current
    try {
      const db = createBrowserDb()
      const [m, sc, st] = await Promise.all([getMatch(db, matchId), getScorecard(db, matchId), getInningsStates(db, matchId).catch(() => [])])
      const active = pickActiveInnings(sc.innings, selectedRef.current, m.status)
      const b = active ? await getAllMatchBalls(db, matchId, active.id) : []
      if (seq !== requestRef.current) return // a newer refetch superseded this one
      setMatch(m)
      setCard(sc)
      setBalls(b)
      setStates(st)
      setFetchedAt(new Date())
    } catch {
      // keep what we have; a NOT_FOUND match simply stays null
    } finally {
      if (seq === requestRef.current) setLoading(false)
    }
  }, [matchId])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load; state is set after the awaited fetch
    void refetch()
    const db = createBrowserDb()
    let timer: ReturnType<typeof setTimeout> | null = null
    let poll: ReturnType<typeof setInterval> | null = null
    const schedule = () => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => { void refetch() }, 250) // coalesce bursts of ball/innings changes
    }
    const stopPolling = () => { if (poll) { clearInterval(poll); poll = null } }
    const unsubscribe = subscribeMatch(db, matchId, schedule, (status) => {
      if (status === 'SUBSCRIBED') { stopPolling(); return }
      // Polling fallback only while the channel is unhealthy.
      if ((status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') && !poll) {
        poll = setInterval(() => { void refetch() }, POLL_MS)
      }
    })
    const onVisible = () => { if (document.visibilityState === 'visible') void refetch() }
    document.addEventListener('visibilitychange', onVisible)
    const tick = setInterval(() => setNow(new Date()), 15_000)
    return () => {
      clearInterval(tick)
      unsubscribe()
      document.removeEventListener('visibilitychange', onVisible)
      if (timer) clearTimeout(timer)
      stopPolling()
    }
  }, [matchId, refetch])

  // Switching innings tab refetches that innings' balls.
  const pickInnings = (id: string | null) => { selectedRef.current = id; setSelectedId(id); void refetch() }

  const labels = useMemo(() => ballLabels(balls), [balls])
  const playerNameMap = useMemo(
    () => new Map((card?.players ?? []).map(p => [p.id as string, (p.display_name ?? 'Player') as string])),
    [card],
  )
  const dismissalText = useMemo(
    () => new Map((card?.batting ?? []).map(b => [b.match_player_id as string, b.dismissal_text as string | null])),
    [card],
  )

  if (loading) {
    return (
      <div style={{ paddingTop: 'var(--nav-h)', textAlign: 'center', padding: '80px 0', color: 'var(--muted)' }}>
        Loading...
      </div>
    )
  }

  if (!match || !card) {
    return <div style={{ paddingTop: 'var(--nav-h)', textAlign: 'center', padding: '80px 0', color: 'var(--muted)' }}>Match not found.</div>
  }

  const innings = card.innings
  const activeInnings = pickActiveInnings(innings, selectedId, match.status)
  // Innings break and no tab chosen: the headline is innings 1's final score and the chase target.
  const atBreak = match.status === 'innings_break' && selectedId === null && activeInnings?.status !== 'in_progress'
  const state = computeInningsState(balls as unknown as BallEvent[], playerNameMap)
  const ballText = (b: BallPublic) => publicBallText(b, id => playerNameMap.get(id) ?? 'Player')

  // A result entered by hand: there is no scorecard to show.
  const byHand = innings.length === 0 && (match.status === 'completed' || match.status === 'abandoned')
  // The selected innings from its balls (freshest), the others from the live state view.
  const headerStates = [
    ...states.filter(st => st.innings_id !== activeInnings?.id),
    ...(activeInnings && balls.length > 0 ? [{ batting_side: activeInnings.batting_side, innings_number: activeInnings.innings_number, total_runs: state.totalRuns, wickets: state.wickets, legal_balls: state.legalBalls }] : []),
  ]
  const names = sideNames(match, club.shortName)
  const scores = sideScores(headerStates, match.our_team_side, byHand ? { ours: match.our_score, theirs: match.their_score } : undefined)
  const battingSide = match.status === 'in_progress' ? activeInnings?.batting_side ?? null : null

  function exportCSV() {
    const rows = [
      ['Batter', 'R', 'B', '4s', '6s', 'SR'],
      ...Object.values(state.batterStats).map(b =>
        [b.name, b.runs, b.balls, b.fours, b.sixes, b.strikeRate]
      ),
      [],
      ['Bowler', 'O', 'R', 'W', 'Wd', 'NB', 'Econ'],
      ...Object.values(state.bowlerStats).map(b =>
        [b.name, b.overs, b.runs, b.wickets, b.wides, b.noBalls, b.economy]
      ),
    ]
    const csv = rows.map(r => r.join(',')).join('\n')
    const blob = new Blob([csv], { type: 'text/csv' })
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `scorecard-${matchId}.csv`; a.click()
  }

  return (
    <>
      <style>{`
        @media print {
          nav, .no-print { display: none !important; }
          body { background: white; color: black; }
        }
        .live-page { min-height: 100vh; padding-bottom: 80px; }



        .score-detail { font-size: 14px; font-weight: 400; color: var(--muted); }
        .score-target { display: inline-flex; align-items: center; gap: 8px; color: var(--warn); }

        .sc-block {
          background: rgb(var(--c-card) / 0.7);
          border: 1px solid rgb(var(--c-blue-mid) / 0.12);
          border-radius: 12px;
          overflow: hidden;
          margin-bottom: 20px;
          position: relative;
        }
        .sc-tbl-scroll { overflow-x: auto; -webkit-overflow-scrolling: touch; }
        .sc-block::before {
          content: '';
          position: absolute; top: 0; left: 0; right: 0;
          height: 1px;
          background: linear-gradient(90deg, transparent, rgb(var(--c-blue-mid) / 0.3), transparent);
        }
        .sc-block-header {
          padding: 12px 20px;
          background: rgb(var(--c-surface) / 0.5);
          border-bottom: 1px solid rgb(var(--c-blue-mid) / 0.08);
          font-family: 'Outfit', sans-serif;
          font-size: 10px; font-weight: 700;
          text-transform: uppercase; letter-spacing: 0.18em;
          color: rgb(var(--c-ink-soft) / calc(0.4 * var(--ink-k)));
        }

        .sc-table { width: 100%; border-collapse: collapse; font-size: 13px; }
        .sc-table th {
          font-family: 'Outfit', sans-serif;
          font-size: 9px; font-weight: 700;
          letter-spacing: 0.15em; text-transform: uppercase;
          color: rgb(var(--c-ink-soft) / calc(0.3 * var(--ink-k)));
          text-align: right; padding: 8px 12px;
          border-bottom: 1px solid rgb(var(--c-blue-mid) / 0.08);
        }
        .sc-table th:first-child { text-align: left; }
        .sc-table td {
          padding: 10px 12px;
          border-bottom: 1px solid rgb(var(--c-blue-mid) / 0.05);
          text-align: right;
          color: rgb(var(--c-ink-soft) / calc(0.5 * var(--ink-k)));
          font-family: 'Outfit', sans-serif;
        }
        .sc-table td:first-child { text-align: left; color: rgb(var(--c-ink)); font-weight: 600; }
        .sc-table tbody tr:last-child td { border-bottom: none; }
        .sc-table tbody tr:hover { background: rgba(37,99,235,0.04); }


        .big-num { font-family: 'Syne', sans-serif; font-size: 16px; font-weight: 800; color: rgb(var(--c-blue-bright)); }

        /* Hide less critical columns on small screens */
        @media (max-width: 500px) {
          .sc-hide { display: none; }
          .sc-table th, .sc-table td { padding: 9px 8px; font-size: 12px; }
          .live-page { padding-bottom: 40px; }
          .no-print { display: none; }
        }
      `}</style>

      <div className="live-page">
        <div className="container">
          <MatchHeader titleTestId="match-title"
            kicker={[matchLabel(match), match.ground?.name].filter(Boolean).join(' · ')}
            home={{ name: names.home, score: scores.home, batting: battingSide === 'home' }}
            away={{ name: names.away, score: scores.away, batting: battingSide === 'away' }}
            status={<>
              {match.status === 'in_progress' ? <Badge tone="live" />
                : match.status === 'innings_break' ? <Badge tone="neutral">Innings break</Badge>
                : byHand ? null : <Badge tone="neutral">{match.status.replace('_', ' ')}</Badge>}
              {atBreak && <span>Target {inningsBreakTarget(innings, activeInnings, state.totalRuns)}</span>}
              {byHand && match.result_text && <span>{match.result_text}</span>}
              {match.status !== 'completed' && activeInnings?.target && (activeInnings.target - state.totalRuns) > 0 && (
                <span className="score-target">
                  Need {activeInnings.target - state.totalRuns} off {(((match.overs_per_innings ?? 0) * 6) - state.legalBalls)} balls
                  {activeInnings.is_dls && <Badge tone="info" className="dls-badge">DLS</Badge>}
                </span>
              )}
              {!byHand && state.legalBalls > 0 && <span className="score-detail">Run rate {((state.totalRuns / state.legalBalls) * 6).toFixed(2)}</span>}
              {fetchedAt && !byHand && <span className="score-detail">{updatedAgo(fetchedAt, now)}</span>}
            </>}
            actions={<>
              <MatchShare match={match} refreshKey={`${state.totalRuns}-${state.wickets}-${state.legalBalls}`} />
              <MatchPhotosLink matchId={match.id} />
              {!byHand && <><Button variant="quiet" onClick={exportCSV}>Export CSV</Button><Button variant="quiet" onClick={() => window.print()}>Print</Button></>}
            </>} />
        </div>

        <div className="container">
          {innings.length > 1 && (
            <div className="no-print" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 20 }}>
              {innings.map(i => (
                <button
                  key={i.id}
                  className={i.id === activeInnings?.id ? 'btn btn-primary' : 'btn btn-ghost'}
                  style={{ fontSize: 12 }}
                  onClick={() => pickInnings(i.id)}
                >
                  Innings {i.innings_number}
                </button>
              ))}
            </div>
          )}
          {/* Current over */}
          {state.currentOverBalls.length > 0 && (
            <div style={{ marginBottom: 24 }}>
              <div style={{ fontFamily: 'Outfit, sans-serif', fontSize: 11, fontWeight: 700, letterSpacing: '0.18em', textTransform: 'uppercase', color: 'rgb(var(--c-ink-soft) / calc(0.4 * var(--ink-k)))', marginBottom: 8 }}>This over</div>
              <OverDots balls={state.currentOverBalls} />
            </div>
          )}

          {/* Batters */}
          {Object.values(state.batterStats).filter(b => !b.isOut).length > 0 && (
            <div className="sc-block">
              <div className="sc-block-header">At the crease</div>
              <div className="sc-tbl-scroll">
                <table className="sc-table">
                  <thead><tr><th>Batter</th><th>R</th><th>B</th><th>4s</th><th>6s</th><th className="sc-hide">SR</th></tr></thead>
                  <tbody>
                    {Object.values(state.batterStats)
                      .filter(b => !b.isOut && (b.matchPlayerId === state.currentStrikerId || b.matchPlayerId === state.currentNonStrikerId))
                      .map(b => (
                        <tr key={b.matchPlayerId}>
                          <td>{b.name}{b.matchPlayerId === state.currentStrikerId ? ' *' : ''}</td>
                          <td><span className="big-num">{b.runs}</span></td>
                          <td>{b.balls}</td>
                          <td>{b.fours}</td>
                          <td>{b.sixes}</td>
                          <td className="sc-hide">{b.strikeRate}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Batting scorecard */}
          <div className="sc-block">
            <div className="sc-block-header">Batting</div>
            <div className="sc-tbl-scroll">
              <table className="sc-table">
                <thead><tr><th>Batter</th><th>R</th><th>B</th><th>4s</th><th>6s</th><th className="sc-hide">SR</th></tr></thead>
                <tbody>
                  {Object.values(state.batterStats).map(b => (
                    <tr key={b.matchPlayerId}>
                      <td>
                        <div>{b.name}</div>
                        <div style={{ fontSize: 10, color: 'rgb(var(--c-ink-soft) / calc(0.3 * var(--ink-k)))', marginTop: 2 }}>{dismissalText.get(b.matchPlayerId) ?? (b.isOut ? 'out' : 'not out')}</div>
                      </td>
                      <td><span className="big-num">{b.runs}</span></td>
                      <td>{b.balls}</td>
                      <td>{b.fours}</td>
                      <td>{b.sixes}</td>
                      <td className="sc-hide">{b.strikeRate}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div style={{ padding: '10px 16px', borderTop: '1px solid rgb(var(--c-blue-mid) / 0.08)', fontSize: 12, fontFamily: 'Outfit, sans-serif', display: 'flex', justifyContent: 'space-between', background: 'rgb(var(--c-surface) / 0.3)' }}>
              <span style={{ color: 'rgb(var(--c-ink-soft) / calc(0.4 * var(--ink-k)))' }}>Extras</span>
              <span style={{ color: 'rgb(var(--c-ink-soft))', fontWeight: 600 }}>
                {state.extras.total} (b {state.extras.bye}, lb {state.extras.leg_bye}, wd {state.extras.wide}, nb {state.extras.no_ball})
              </span>
            </div>
          </div>

          {/* Bowling scorecard */}
          <div className="sc-block">
            <div className="sc-block-header">Bowling</div>
            <div className="sc-tbl-scroll">
              <table className="sc-table">
                <thead><tr><th>Bowler</th><th>O</th><th>R</th><th>W</th><th className="sc-hide">Wd</th><th className="sc-hide">NB</th><th>Econ</th></tr></thead>
                <tbody>
                  {Object.values(state.bowlerStats).map(b => (
                    <tr key={b.matchPlayerId}>
                      <td>{b.name}</td>
                      <td>{b.overs}</td>
                      <td>{b.runs}</td>
                      <td><span className="big-num" style={{ color: 'rgb(var(--c-red-soft))' }}>{b.wickets}</span></td>
                      <td className="sc-hide">{b.wides}</td>
                      <td className="sc-hide">{b.noBalls}</td>
                      <td>{b.economy}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Fall of wickets */}
          {state.fallOfWickets.length > 0 && (
            <div style={{ fontFamily: 'Outfit, sans-serif', fontSize: 12, color: 'rgb(var(--c-ink-soft) / calc(0.45 * var(--ink-k)))', marginBottom: 24 }}>
              <strong style={{ color: 'rgb(var(--c-ink-soft) / calc(0.3 * var(--ink-k)))', fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', fontSize: 10 }}>Fall of wickets: </strong>
              {state.fallOfWickets.map(f => (
                <span key={f.wicketNumber} style={{ marginRight: 12 }}>
                  {f.wicketNumber}/{f.runs} ({playerNameMap.get(f.matchPlayerId) ?? '?'}, {f.over} ov)
                </span>
              ))}
            </div>
          )}

          {/* Ball-by-ball commentary */}
          {balls.length > 0 && (
            <div className="sc-block" style={{ marginBottom: 20 }}>
              <div className="sc-block-header">Ball by Ball</div>
              <div style={{ padding: '4px 0' }}>
                {[...balls].reverse().slice(0, 10).map(b => {
                  const overLabel = labels.get(b.id) ?? ''
                  const isWicket = !!b.dismissal_type
                  const isBoundary = b.is_boundary_four || b.is_boundary_six
                  return (
                    <div key={b.id} style={{
                      display: 'flex',
                      gap: 14,
                      padding: '10px 16px',
                      borderBottom: '1px solid rgb(var(--c-blue-mid) / 0.05)',
                      alignItems: 'flex-start',
                    }}>
                      <span style={{
                        fontFamily: 'Outfit, monospace',
                        fontSize: 11,
                        color: 'rgb(var(--c-ink-soft) / calc(0.3 * var(--ink-k)))',
                        flexShrink: 0,
                        paddingTop: 2,
                        minWidth: 32,
                      }}>
                        {overLabel}
                      </span>
                      <span style={{
                        fontFamily: 'Outfit, sans-serif',
                        fontSize: 13,
                        color: isWicket
                          ? 'rgb(var(--c-red-soft))'
                          : isBoundary
                            ? 'rgb(var(--c-blue-bright))'
                            : 'rgb(var(--c-ink-soft) / calc(0.65 * var(--ink-k)))',
                        lineHeight: 1.5,
                      }}>
                        {ballText(b)}
                      </span>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  )
}
