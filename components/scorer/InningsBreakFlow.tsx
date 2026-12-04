'use client'
import { useRef, useState } from 'react'
import type { InningsState, MatchPlayer } from '@/lib/cricket/types'
import { oversDisplay } from '@/lib/cricket/engine'
import { dlsTarget } from '@/lib/cricket/dls'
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
  const inn1EndedEarly = completedState.legalBalls < oversPerInnings * 6
  // DLS state: only offered when innings 1 ended before the full allocation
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

      {/* Phase: result — innings 1 summary + single CTA */}
      {phase === 'result' && (
        <>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 11, fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--muted)', marginBottom: 10 }}>
            Innings 1 Complete
          </div>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 56, fontWeight: 900, color: 'var(--lime)', lineHeight: 1, marginBottom: 4 }}>
            {completedState.totalRuns}<span style={{ fontSize: 36, color: 'var(--muted)' }}>/{completedState.wickets}</span>
          </div>
          <div style={{ color: 'var(--muted)', fontSize: 15, marginBottom: 28 }}>
            {oversDisplay(completedState.legalBalls)} overs
          </div>

          {/* DLS section — only appears when innings 1 ended before the full allocation */}
          {inn1EndedEarly && (
            <div style={{ background: 'var(--panel)', border: '1px solid var(--border)', borderRadius: 10, padding: '14px 16px', marginBottom: 16 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', marginBottom: useDls ? 14 : 0 }}>
                <input type="checkbox" checked={useDls} onChange={e => setUseDls(e.target.checked)} style={{ width: 16, height: 16, accentColor: 'var(--blue-mid)', cursor: 'pointer' }} />
                <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--text)' }}>Apply DLS method</span>
              </label>
              {useDls && (
                <>
                  <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 10 }}>
                    Team 1 batted {oversDisplay(completedState.legalBalls)} overs. How many overs will Team 2 face?
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <input
                      type="number"
                      min={1}
                      max={oversPerInnings}
                      value={team2OversAllocated}
                      onChange={e => setTeam2OversAllocated(Math.max(1, Math.min(oversPerInnings, Number(e.target.value))))}
                      style={{ width: 72, padding: '7px 10px', borderRadius: 6, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 16, textAlign: 'center' }}
                    />
                    <span style={{ color: 'var(--muted)', fontSize: 13 }}>overs</span>
                  </div>
                  <div style={{ marginTop: 10, fontSize: 13 }}>
                    DLS target (approx.): <strong style={{ color: 'var(--gold)', fontSize: 17 }}>{dlsTarget(completedState.totalRuns, inn1OversUsed, team2OversAllocated)}</strong>
                  </div>
                </>
              )}
            </div>
          )}

          <div style={{ background: 'var(--panel)', border: '1px solid var(--border)', borderRadius: 10, padding: '14px 16px', marginBottom: 28, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: 13, color: 'var(--muted)' }}>{useDls ? 'DLS target to win' : 'Target to win'}</span>
            <span style={{ fontFamily: 'var(--font-display)', fontSize: 26, fontWeight: 900, color: 'var(--gold)' }}>{effectiveTarget}</span>
          </div>

          <button
            className="btn btn-primary"
            onClick={() => setPhase('pre_match')}
            style={{ width: '100%', justifyContent: 'center', padding: '16px', fontSize: 16, minHeight: 54 }}
          >
            Set Up Innings 2 →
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
