'use client'
import { useRef, useState } from 'react'
import type { InningsState, MatchPlayer } from '@/lib/cricket/types'
import { oversDisplay } from '@/lib/cricket/engine'
import { dlsTarget } from '@/lib/cricket/dls'
import { bestBowling, extrasText, topScore } from '@/lib/cricket/inningsSummary'
import PlayerSelectModal from './PlayerSelectModal'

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

const card: React.CSSProperties = { background: 'var(--panel)', border: '1px solid var(--border)', borderRadius: 12, padding: '14px 16px', marginBottom: 12 }
const label: React.CSSProperties = { fontSize: 11, fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--muted)' }
const row: React.CSSProperties = { display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 13, color: 'var(--muted)', padding: '3px 0' }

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
  const [opener1, setOpener1] = useState<string | null>(null)
  const [opener2, setOpener2] = useState<string | null>(null)
  const [openingBowler, setOpeningBowler] = useState<string | null>(null)
  const [selectingFor, setSelectingFor] = useState<'opener1' | 'opener2' | 'bowler' | null>(null)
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
    <div style={{ maxWidth: 560, margin: '0 auto', padding: '24px 20px 48px' }}>

      {/* Phase: result — the innings summary, the target, then start the chase. */}
      {phase === 'result' && (
        <>
          <section aria-label={`${battingName} innings`} style={card}>
            <div style={label}>{battingName} innings</div>
            <div style={{ fontFamily: 'var(--font-display)', fontSize: 40, fontWeight: 900, color: 'var(--lime)', lineHeight: 1.1, margin: '4px 0 10px' }}>
              {completedState.totalRuns}<span style={{ fontSize: 28, color: 'var(--muted)' }}>/{completedState.wickets}</span>
              <span style={{ fontFamily: 'var(--font-body)', fontSize: 14, fontWeight: 400, color: 'var(--muted)', marginLeft: 8 }}>({oversDisplay(completedState.legalBalls)} ov)</span>
            </div>
            {top && <div style={row}><span>Top score</span><b>{top}</b></div>}
            {best && <div style={row}><span>Best bowling</span><b>{best}</b></div>}
            <div style={row}><span>Extras</span><b>{extrasText(completedState.extras)}</b></div>
          </section>

          <section aria-label="Target" style={{ ...card, borderColor: 'rgba(245,179,1,0.4)' }}>
            <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--gold)' }}>
              {chasingName} need {effectiveTarget} to win{useDls ? ' (DLS)' : ''}
            </div>
            <div style={{ color: 'var(--muted)', fontSize: 13, marginTop: 3 }}>
              {chaseOvers} overs · {(effectiveTarget / Math.max(1, chaseOvers)).toFixed(2)} an over
            </div>
            {!dlsOpen && (
              <button type="button" onClick={() => setDlsOpen(true)}
                style={{ marginTop: 6, minHeight: 44, padding: 0, background: 'none', border: 'none', color: 'var(--sky)', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
                Rain? Revise target (DLS) →
              </button>
            )}
            {dlsOpen && (
              <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', minHeight: 44, marginBottom: useDls ? 8 : 0 }}>
                  <input type="checkbox" checked={useDls} onChange={e => setUseDls(e.target.checked)} style={{ width: 18, height: 18, accentColor: 'var(--blue-mid)', cursor: 'pointer' }} />
                  <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--text)' }}>Apply DLS method</span>
                </label>
                {useDls && (
                  <>
                    <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 10 }}>
                      {battingName} batted {oversDisplay(completedState.legalBalls)} overs. How many overs will {chasingName} face?
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <input
                        type="number"
                        aria-label="Overs for the chase"
                        min={1}
                        max={oversPerInnings}
                        value={team2OversAllocated}
                        onChange={e => setTeam2OversAllocated(Math.max(1, Math.min(oversPerInnings, Number(e.target.value))))}
                        style={{ width: 72, minHeight: 44, padding: '7px 10px', borderRadius: 6, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 16, textAlign: 'center' }}
                      />
                      <span style={{ color: 'var(--muted)', fontSize: 13 }}>overs (DLS Standard Edition, approximate)</span>
                    </div>
                  </>
                )}
              </div>
            )}
          </section>

          <button type="button" className="btn btn-ghost" onClick={onScorecard}
            style={{ width: '100%', justifyContent: 'center', minHeight: 48, marginBottom: 16 }}>
            View full scorecard
          </button>

          <button
            className="btn btn-primary"
            onClick={() => setPhase('pre_match')}
            style={{ width: '100%', justifyContent: 'center', padding: '16px', fontSize: 16, minHeight: 54 }}
          >
            {`Start ${chasingName}'s innings →`}
          </button>
          {error && <p style={{ color: 'var(--red)', marginTop: 10, fontSize: 14 }}>{error}</p>}
        </>
      )}

      {/* Phase: pre_match — select openers + bowler */}
      {phase === 'pre_match' && (
        <>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 11, fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--muted)', marginBottom: 10 }}>
            Innings 2
          </div>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 26, fontWeight: 900, marginBottom: 20 }}>
            Select openers &amp; bowler
          </div>

          {[
            { label: 'Opening Batter 1', value: opener1, setter: () => setSelectingFor('opener1') },
            { label: 'Opening Batter 2', value: opener2, setter: () => setSelectingFor('opener2') },
            { label: 'Opening Bowler',   value: openingBowler, setter: () => setSelectingFor('bowler') },
          ].map(({ label, value, setter }) => (
            <div key={label} style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 11, color: 'var(--dim)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 6 }}>{label}</div>
              <button
                className={value ? 'btn btn-outline' : 'btn btn-ghost'}
                onClick={setter}
                style={{ width: '100%', justifyContent: 'flex-start', minHeight: 50, fontSize: 15 }}
              >
                {value ? playerName(value) : `Select ${label}…`}
              </button>
            </div>
          ))}

          <button
            className="btn btn-primary"
            onClick={handleResume}
            disabled={!opener1 || !opener2 || !openingBowler || saving || !!disabledReason}
            title={disabledReason ?? undefined}
            style={{ width: '100%', justifyContent: 'center', padding: '16px', fontSize: 16, minHeight: 54, marginTop: 8 }}
          >
            {saving ? 'Starting...' : 'Start Scoring →'}
          </button>
          {disabledReason && <p style={{ color: 'var(--muted)', marginTop: 10, fontSize: 13 }}>{disabledReason}</p>}
          {error && <p style={{ color: 'var(--red)', marginTop: 10, fontSize: 14 }}>{error}</p>}
        </>
      )}

      {/* Player select modals */}
      {selectingFor === 'opener1' && (
        <PlayerSelectModal
          purpose="new_batter"
          players={battingPlayers}
          playerName={playerName}
          excludeIds={[opener2].filter(Boolean) as string[]}
          confirmLabel={name => `${name} to open`}
          onSelect={id => { setOpener1(id); setSelectingFor(null) }}
          onClose={() => setSelectingFor(null)}
        />
      )}
      {selectingFor === 'opener2' && (
        <PlayerSelectModal
          purpose="new_batter"
          players={battingPlayers}
          playerName={playerName}
          excludeIds={[opener1].filter(Boolean) as string[]}
          confirmLabel={name => `${name} to open`}
          onSelect={id => { setOpener2(id); setSelectingFor(null) }}
          onClose={() => setSelectingFor(null)}
        />
      )}
      {selectingFor === 'bowler' && (
        <PlayerSelectModal
          purpose="change_bowler"
          players={bowlingPlayers}
          playerName={playerName}
          confirmLabel={name => `${name} to bowl`}
          onSelect={id => { setOpeningBowler(id); setSelectingFor(null) }}
          onClose={() => setSelectingFor(null)}
        />
      )}
    </div>
  )
}
