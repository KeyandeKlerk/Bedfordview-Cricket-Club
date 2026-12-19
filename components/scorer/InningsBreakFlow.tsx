'use client'
import { useRef, useState } from 'react'
import type { InningsState, MatchPlayer } from '@/lib/cricket/types'
import { oversDisplay } from '@/lib/cricket/engine'
import { dlsTarget } from '@/lib/cricket/dls'
import { bestBowling, extrasText, topScore } from '@/lib/cricket/inningsSummary'
import st from './setup.module.css'
import fin from './finish.module.css'
import OpenersPicker, { resolveOpeners, type Openers } from './OpenersPicker'

interface Props {
  completedState: InningsState
  innings2BattingSide: 'home' | 'away'  // correct side for innings 2 (passed from ScorerShell)
  oversPerInnings: number
  /** The chase target the server set on the pending innings (end_innings); null until known. */
  target: number | null
  battingPlayers: MatchPlayer[]
  bowlingPlayers: MatchPlayer[]
  playerName: (id: string) => string
  /** The side that batted first, and the side about to chase. */
  battingName: string
  chasingName: string
  /** Opens the scorer's full scorecard. */
  onScorecard: () => void
  /** Write controls off (lock not held, club read-only, offline), with the reason shown. */
  disabledReason?: string | null
  /**
   * start_innings for innings 2 (after revise_innings on the pending innings when DLS applies); resolves to an
   * error message, or null on success.
   */
  onStartInnings2: (
    openerId1: string, openerId2: string, openingBowlerId: string, dls: { overs: number; target: number } | null,
  ) => Promise<string | null>
}

type Phase = 'result' | 'pre_match'


export default function InningsBreakFlow({
  completedState,
  oversPerInnings,
  target,
  battingPlayers,
  bowlingPlayers,
  playerName,
  battingName,
  chasingName,
  onScorecard,
  disabledReason,
  onStartInnings2,
}: Props) {
  const [phase, setPhase] = useState<Phase>('result')
  const [picked, setPicked] = useState<Openers>({ striker: null, nonStriker: null, bowler: null })
  // Batting positions 1 and 2 open unless the scorer changes them; the bowler is chosen.
  const [opener1, opener2] = resolveOpeners(battingPlayers, picked.striker, picked.nonStriker)
  const openingBowler = picked.bowler
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // DLS sits behind "Rain? Revise target (DLS) →" (a short first innings, or rain before the chase).
  const [dlsOpen, setDlsOpen] = useState(false)
  const inn1OversUsed = Math.floor(completedState.legalBalls / 6)
  const [useDls, setUseDls] = useState(false)
  const [team2OversAllocated, setTeam2OversAllocated] = useState(inn1OversUsed)
  // Synchronous guard against double-tap — React state updates are async and
  // a fast second tap can slip through before the first re-render.
  const savingRef = useRef(false)

  // The server sets the target when innings 1 closes (runs + penalty runs + 1); fall back to runs + 1.
  const standardTarget = target ?? completedState.totalRuns + 1
  const effectiveTarget = useDls
    ? dlsTarget(completedState.totalRuns, inn1OversUsed, team2OversAllocated)
    : standardTarget

  const chaseOvers = useDls ? team2OversAllocated : oversPerInnings
  const top = topScore(completedState, playerName)
  const best = bestBowling(completedState, playerName)

  async function handleResume() {
    if (!opener1 || !opener2 || !openingBowler || disabledReason) return
    if (savingRef.current) return
    savingRef.current = true
    setSaving(true)
    setError(null)
    try {
      const failure = await onStartInnings2(opener1, opener2, openingBowler,
        useDls ? { overs: team2OversAllocated, target: effectiveTarget } : null)
      if (failure) setError(failure)
    } finally {
      setSaving(false)
      savingRef.current = false
    }
  }

  return (
    <div className={phase === 'result' ? fin.screen : st.screen}>

      {/* Phase: result — the innings summary, the target, then start the chase. */}
      {phase === 'result' && (
        <>
          <h1 className={fin.h1}>Innings break</h1>
          <section aria-label={`${battingName} innings`} className={fin.card}>
            <p className={fin.kicker}>{battingName} innings · {oversDisplay(completedState.legalBalls)} overs</p>
            <div className={fin.total}>{completedState.totalRuns}/{completedState.wickets}</div>
            <ul className={fin.rows}>
              {top && <li><span>Top score</span><b>{top}</b></li>}
              {best && <li><span>Best bowling</span><b>{best}</b></li>}
              <li><span>Extras</span><b>{extrasText(completedState.extras)}</b></li>
            </ul>
          </section>

          <section aria-label="Target" className={`${fin.card} ${fin.target}`}>
            <p className={fin.targetLine}>{chasingName} need {effectiveTarget} to win{useDls ? ' (DLS)' : ''}</p>
            <p className={fin.kicker}>
              from {chaseOvers} over{chaseOvers === 1 ? '' : 's'} · {(effectiveTarget / Math.max(1, chaseOvers)).toFixed(2)} an over
            </p>
            {!dlsOpen && (
              <button type="button" className={fin.quiet} style={{ alignSelf: 'flex-start', padding: 0 }} onClick={() => setDlsOpen(true)}>
                Rain? Revise the target (DLS)
              </button>
            )}
            {dlsOpen && (
              <div style={{ width: '100%', paddingTop: 12, borderTop: '1px solid var(--border)' }}>
                <label className={st.freeHit} style={{ marginTop: 0 }}>
                  <input type="checkbox" checked={useDls} onChange={e => setUseDls(e.target.checked)} />
                  Apply DLS method
                </label>
                {useDls && (
                  <>
                    <p className={fin.kicker} style={{ margin: '4px 0 10px' }}>
                      {battingName} batted {oversDisplay(completedState.legalBalls)} overs. How many overs will {chasingName} face?
                    </p>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <input
                        type="number"
                        aria-label="Overs for the chase"
                        min={1}
                        max={oversPerInnings}
                        value={team2OversAllocated}
                        onChange={e => setTeam2OversAllocated(Math.max(1, Math.min(oversPerInnings, Number(e.target.value))))}
                        style={{ width: 72, minHeight: 44, padding: '7px 10px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 16, textAlign: 'center' }}
                      />
                      <span className={fin.kicker}>overs (DLS Standard Edition, approximate)</span>
                    </div>
                  </>
                )}
              </div>
            )}
          </section>

          <button type="button" className={fin.quiet} onClick={onScorecard}>See the full scorecard</button>
          <button type="button" className={fin.primary} onClick={() => setPhase('pre_match')}>
            {`Start ${chasingName}'s innings`}
          </button>
          {error && <p className={fin.error}>{error}</p>}
        </>
      )}

      {/* Phase: pre_match — select openers + bowler */}
      {phase === 'pre_match' && (
        <>
          <h1 className={st.h1}>Who&apos;s opening?</h1>
          <p className={st.meta} style={{ marginBottom: 16 }}>{chasingName} bat · innings 2</p>

          <OpenersPicker
            batters={battingPlayers}
            bowlers={bowlingPlayers}
            playerName={playerName}
            striker={opener1}
            nonStriker={opener2}
            bowler={openingBowler}
            onChange={setPicked}
          />

          <div className={st.footer}>
            {disabledReason && <p className={st.missing}>{disabledReason}</p>}
            {!disabledReason && !openingBowler && <p className={st.missing}>Tap the opening bowler.</p>}
            {error && <p className={st.missing} style={{ color: 'var(--red)' }}>{error}</p>}
            <button type="button" className={st.primary} onClick={handleResume}
              disabled={!opener1 || !opener2 || !openingBowler || saving || !!disabledReason}>
              {saving ? 'Starting…' : 'Start scoring'}
            </button>
          </div>
        </>
      )}

    </div>
  )
}
