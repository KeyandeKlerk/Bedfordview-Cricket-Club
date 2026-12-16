'use client'
import { useDialogA11y } from '@/components/ui/useDialogA11y'
import { useState } from 'react'
import type { BallEvent, DismissalType, ExtrasType, MatchPlayer } from '@/lib/cricket/types'
import { EITHER_END_DISMISSALS } from '@/lib/cricket/engine'
import { ALL_DISMISSAL_TYPES } from './WicketModal'

interface Props {
  ball: BallEvent
  playerName: (id: string) => string
  /** Batting-side players (non-substitutes) for the striker / non-striker. */
  battingPlayers?: MatchPlayer[]
  /** Fielding-side players who may bowl. */
  bowlers?: MatchPlayer[]
  /** Fielding-side players (substitutes included) for the fielder. */
  fieldingPlayers?: MatchPlayer[]
  /**
   * The ball is the innings' latest: a wicket may be added or removed, or the dismissed batter changed. On an
   * earlier ball that would change who comes in for every later ball, so only the type and fielder are editable.
   */
  isLatestBall?: boolean
  /** Persists through correct_ball (online only). */
  onSave: (updated: BallEvent) => void
  onClose: () => void
  /** Why corrections are unavailable right now (offline, unsynced ball, read-only); null when allowed. */
  disabledReason?: string | null
}

const EXTRAS: (ExtrasType | '')[] = ['', 'wide', 'no_ball', 'bye', 'leg_bye', 'penalty']
const EXTRAS_LABELS: Record<string, string> = {
  '': 'None',
  wide: 'Wide',
  no_ball: 'No Ball',
  bye: 'Bye',
  leg_bye: 'Leg Bye',
  penalty: 'Penalty',
}

export default function CorrectBallModal({
  ball, playerName, onSave, onClose, disabledReason,
  battingPlayers = [], bowlers = [], fieldingPlayers = [], isLatestBall = false,
}: Props) {
  const dialogRef = useDialogA11y<HTMLDivElement>(onClose)
  const [runsOffBat, setRunsOffBat]     = useState(ball.runs_off_bat)
  const [extrasType, setExtrasType]     = useState<ExtrasType | ''>(ball.extras_type ?? '')
  const [extrasRuns, setExtrasRuns]     = useState(ball.extras_runs)
  const [isFour, setIsFour]             = useState(ball.is_boundary_four)
  const [isSix, setIsSix]               = useState(ball.is_boundary_six)
  const [saving, setSaving]             = useState(false)
  const [batterId, setBatterId]         = useState(ball.batter_id)
  const [nonStrikerId, setNonStrikerId] = useState(ball.non_striker_id)
  const [bowlerId, setBowlerId]         = useState(ball.bowler_id)
  const [dismissal, setDismissal]       = useState<DismissalType | ''>(ball.dismissal_type ?? '')
  // Which end is out, so the dismissed batter follows a striker/non-striker correction.
  const [outEnd, setOutEnd]             = useState<'striker' | 'non_striker'>(
    ball.dismissed_player_id && ball.dismissed_player_id === ball.non_striker_id ? 'non_striker' : 'striker')
  const [fielderId, setFielderId]       = useState<string>(ball.fielder_id ?? '')

  const meta = ALL_DISMISSAL_TYPES.find(d => d.type === dismissal)
  const eitherEnd = dismissal !== '' && EITHER_END_DISMISSALS.includes(dismissal)
  const effectiveOutEnd = eitherEnd ? outEnd : 'striker'
  // Who is out may change only on the latest ball (adding/removing a wicket, or the other end).
  const canChangeWhoIsOut = isLatestBall
  const typeChoices = ALL_DISMISSAL_TYPES.filter(d =>
    canChangeWhoIsOut || !ball.dismissed_player_id || d.type === ball.dismissal_type
      || (ball.dismissed_player_id === ball.non_striker_id ? EITHER_END_DISMISSALS.includes(d.type) : true))

  const overLabel = `Over ${ball.over_number + 1}, ball ${ball.ball_in_over + 1}`

  async function handleSave() {
    if (disabledReason) return
    setSaving(true)
    const dismissed = dismissal === '' ? null : (effectiveOutEnd === 'striker' ? batterId : nonStrikerId)
    const fielderKept = meta?.needsFielder ?? false
    const fielderChanged = fielderId !== (ball.fielder_id ?? '')
    const updated: BallEvent = {
      ...ball,
      runs_off_bat: runsOffBat,
      extras_type: extrasType === '' ? null : extrasType,
      extras_runs: extrasRuns,
      is_boundary_four: isFour,
      is_boundary_six: isSix,
      batter_id: batterId,
      non_striker_id: nonStrikerId,
      bowler_id: bowlerId,
      dismissal_type: dismissal === '' ? null : dismissal,
      dismissed_player_id: dismissed,
      fielder_id: fielderKept && fielderId ? fielderId : null,
      // A substitute fielder's name survives only while the fielder is left alone.
      fielder_substitute_name: fielderKept && !fielderChanged ? ball.fielder_substitute_name : null,
      fielder2_id: dismissal === 'run_out' && dismissal === ball.dismissal_type ? (ball.fielder2_id ?? null) : null,
      fielder2_substitute_name: dismissal === 'run_out' && dismissal === ball.dismissal_type ? (ball.fielder2_substitute_name ?? null) : null,
    }
    onSave(updated)
  }

  // When a boundary flag is toggled, set runs accordingly
  function handleFour(checked: boolean) {
    setIsFour(checked)
    if (checked) { setIsSix(false); setRunsOffBat(4) }
  }
  function handleSix(checked: boolean) {
    setIsSix(checked)
    if (checked) { setIsFour(false); setRunsOffBat(6) }
  }

  // Extras with no bat runs
  const extrasNoRuns = extrasType === 'wide' || extrasType === 'bye' || extrasType === 'leg_bye'

  return (
    <div
      style={{
        position: 'fixed', inset: 0,
        background: 'rgba(0,0,0,0.7)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        zIndex: 200, padding: '20px',
      }}
      onClick={onClose}
    >
      <div
        style={{
          background: 'rgb(var(--c-surface))',
          border: '1px solid rgb(var(--c-blue-mid) / 0.25)',
          borderRadius: 14,
          padding: '28px 24px',
          width: '100%',
          maxWidth: 420,
          maxHeight: '100%', overflowY: 'auto',
        }}
        ref={dialogRef} role="dialog" aria-modal="true" aria-label="Correct this ball" tabIndex={-1} onClick={e => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 20 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontFamily: 'var(--font-display)', fontWeight: 800, fontSize: 18, color: 'var(--text)' }}>
              Correct Ball
            </div>
            <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 3 }}>
              {overLabel} · {playerName(ball.bowler_id)} to {playerName(ball.batter_id)}
            </div>
          </div>
          <button onClick={onClose} aria-label="Close" style={{ background: 'none', border: 'none', color: 'var(--muted)', fontSize: 20, cursor: 'pointer', lineHeight: 1, minWidth: 44, minHeight: 44, flexShrink: 0 }}>×</button>
        </div>

        {/* Players */}
        {(battingPlayers.length > 0 || bowlers.length > 0) && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 16 }}>
            {battingPlayers.length > 0 && (
              <>
                <label style={labelStyle}>Striker
                  <select aria-label="Striker" value={batterId} onChange={e => setBatterId(e.target.value)} style={selectStyle}>
                    {withCurrent(battingPlayers, batterId).map(id => <option key={id} value={id}>{playerName(id)}</option>)}
                  </select>
                </label>
                <label style={labelStyle}>Non-striker
                  <select aria-label="Non-striker" value={nonStrikerId} onChange={e => setNonStrikerId(e.target.value)} style={selectStyle}>
                    {withCurrent(battingPlayers, nonStrikerId).map(id => <option key={id} value={id}>{playerName(id)}</option>)}
                  </select>
                </label>
              </>
            )}
            {bowlers.length > 0 && (
              <label style={{ ...labelStyle, gridColumn: '1 / -1' }}>Bowler
                <select aria-label="Bowler" value={bowlerId} onChange={e => setBowlerId(e.target.value)} style={selectStyle}>
                  {withCurrent(bowlers, bowlerId).map(id => <option key={id} value={id}>{playerName(id)}</option>)}
                </select>
              </label>
            )}
          </div>
        )}

        {/* Dismissal */}
        <div style={{ marginBottom: 16 }}>
          <label style={labelStyle}>Dismissal
            <select aria-label="Dismissal" value={dismissal}
              onChange={e => setDismissal(e.target.value as DismissalType | '')}
              disabled={!canChangeWhoIsOut && !ball.dismissal_type}
              style={selectStyle}>
              {(canChangeWhoIsOut || !ball.dismissal_type) && <option value="">Not out</option>}
              {typeChoices.map(d => <option key={d.type} value={d.type}>{d.label}</option>)}
            </select>
          </label>
          {!canChangeWhoIsOut && (
            <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>
              {ball.dismissal_type
                ? 'On an earlier ball only the type and fielder can change; who is out changes only on the latest ball.'
                : 'A wicket can be added only on the latest ball.'}
            </div>
          )}
          {eitherEnd && canChangeWhoIsOut && (
            <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
              {(['striker', 'non_striker'] as const).map(end => (
                <button key={end} onClick={() => setOutEnd(end)} aria-pressed={outEnd === end}
                  style={{ ...chipStyle(outEnd === end), flex: 1 }}>
                  {playerName(end === 'striker' ? batterId : nonStrikerId)} out
                </button>
              ))}
            </div>
          )}
          {meta?.needsFielder && fieldingPlayers.length > 0 && (
            <label style={{ ...labelStyle, marginTop: 8 }}>Fielder
              <select aria-label="Fielder" value={fielderId} onChange={e => setFielderId(e.target.value)} style={selectStyle}>
                <option value="">{ball.fielder_substitute_name && !ball.fielder_id ? `Substitute: ${ball.fielder_substitute_name}` : 'Unknown'}</option>
                {fieldingPlayers.map(p => <option key={p.id} value={p.id}>{playerName(p.id)}</option>)}
              </select>
            </label>
          )}
        </div>

        {/* Extras type */}
        <div style={{ marginBottom: 16 }}>
          <label style={{ fontSize: 11, color: 'var(--dim)', textTransform: 'uppercase', letterSpacing: '0.08em', display: 'block', marginBottom: 6 }}>
            Extras Type
          </label>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {EXTRAS.map(e => (
              <button
                key={e}
                onClick={() => { setExtrasType(e); if (e) setRunsOffBat(0) }}
                style={{
                  padding: '5px 12px', minHeight: 44,
                  borderRadius: 6,
                  border: `1px solid ${extrasType === e ? 'rgb(var(--c-blue-mid) / 0.6)' : 'rgb(var(--c-blue-mid) / 0.15)'}`,
                  background: extrasType === e ? 'rgba(37,99,235,0.2)' : 'transparent',
                  color: extrasType === e ? 'rgb(var(--c-ink-soft))' : 'var(--muted)',
                  fontSize: 12, fontWeight: 600, cursor: 'pointer',
                }}
              >
                {EXTRAS_LABELS[e]}
              </button>
            ))}
          </div>
        </div>

        {/* Extras runs */}
        {extrasType !== '' && (
          <div style={{ marginBottom: 16 }}>
            <label style={{ fontSize: 11, color: 'var(--dim)', textTransform: 'uppercase', letterSpacing: '0.08em', display: 'block', marginBottom: 6 }}>
              Extras Runs
            </label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {[0, 1, 2, 3, 4, 5].map(n => (
                <button
                  key={n}
                  onClick={() => setExtrasRuns(n)}
                  style={{
                    width: 44, height: 44,
                    borderRadius: 6,
                    border: `1px solid ${extrasRuns === n ? 'rgb(var(--c-blue-mid) / 0.6)' : 'rgb(var(--c-blue-mid) / 0.15)'}`,
                    background: extrasRuns === n ? 'rgba(37,99,235,0.2)' : 'transparent',
                    color: extrasRuns === n ? 'rgb(var(--c-ink-soft))' : 'var(--muted)',
                    fontFamily: 'var(--font-display)',
                    fontSize: 14, fontWeight: 800, cursor: 'pointer',
                  }}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Runs off bat (hidden for wide/bye/leg_bye) */}
        {!extrasNoRuns && (
          <div style={{ marginBottom: 16 }}>
            <label style={{ fontSize: 11, color: 'var(--dim)', textTransform: 'uppercase', letterSpacing: '0.08em', display: 'block', marginBottom: 6 }}>
              Runs off Bat
            </label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {[0, 1, 2, 3, 4, 5, 6].map(n => (
                <button
                  key={n}
                  onClick={() => { setRunsOffBat(n); if (n !== 4) setIsFour(false); if (n !== 6) setIsSix(false) }}
                  style={{
                    width: 44, height: 44,
                    borderRadius: 6,
                    border: `1px solid ${runsOffBat === n ? 'rgb(var(--c-blue-mid) / 0.6)' : 'rgb(var(--c-blue-mid) / 0.15)'}`,
                    background: runsOffBat === n ? 'rgba(37,99,235,0.2)' : 'transparent',
                    color: runsOffBat === n ? 'rgb(var(--c-ink-soft))' : 'var(--muted)',
                    fontFamily: 'var(--font-display)',
                    fontSize: 14, fontWeight: 800, cursor: 'pointer',
                  }}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Boundary flags */}
        {!extrasNoRuns && extrasType !== 'penalty' && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 20 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13, color: 'var(--text)' }}>
              <input
                type="checkbox"
                checked={isFour}
                onChange={e => handleFour(e.target.checked)}
                style={{ accentColor: 'var(--blue-mid)', width: 16, height: 16 }}
              />
              Boundary 4
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13, color: 'var(--text)' }}>
              <input
                type="checkbox"
                checked={isSix}
                onChange={e => handleSix(e.target.checked)}
                style={{ accentColor: 'var(--blue-mid)', width: 16, height: 16 }}
              />
              Boundary 6
            </label>
          </div>
        )}

        {disabledReason && (
          <p style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 12 }}>{disabledReason}</p>
        )}

        <div style={{ display: 'flex', gap: 10 }}>
          <button
            onClick={onClose}
            style={{ flex: 1, padding: '11px', minHeight: 44, borderRadius: 8, background: 'transparent', border: '1px solid var(--border)', color: 'var(--muted)', cursor: 'pointer', fontSize: 14, fontWeight: 600 }}
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={saving || !!disabledReason}
            title={disabledReason ?? undefined}
            style={{ flex: 2, padding: '11px', minHeight: 44, borderRadius: 8, background: 'rgba(37,99,235,0.2)', border: '1px solid rgb(var(--c-blue-mid) / 0.4)', color: 'rgb(var(--c-ink-soft))', cursor: saving || disabledReason ? 'not-allowed' : 'pointer', fontSize: 14, fontWeight: 700, opacity: saving || disabledReason ? 0.5 : 1 }}
          >
            {saving ? 'Saving…' : 'Save Correction'}
          </button>
        </div>
      </div>
    </div>
  )
}

const labelStyle: React.CSSProperties = {
  fontSize: 11, color: 'var(--dim)', textTransform: 'uppercase', letterSpacing: '0.08em', display: 'flex', flexDirection: 'column', gap: 6,
  minWidth: 0,
}
const selectStyle: React.CSSProperties = {
  width: '100%', minWidth: 0, minHeight: 44, borderRadius: 8, background: 'var(--surface)', border: '1px solid rgb(var(--c-blue-mid) / 0.25)', color: 'var(--text)',
  fontSize: 14, padding: '0 10px', textTransform: 'none', letterSpacing: 0,
}
function chipStyle(selected: boolean): React.CSSProperties {
  return {
    minHeight: 44, borderRadius: 8, cursor: 'pointer', fontSize: 13, fontWeight: 600,
    border: `1px solid ${selected ? 'rgb(var(--c-blue-mid) / 0.6)' : 'rgb(var(--c-blue-mid) / 0.15)'}`,
    background: selected ? 'rgba(37,99,235,0.2)' : 'transparent', color: selected ? 'rgb(var(--c-ink-soft))' : 'var(--muted)',
  }
}
/** Option ids for a picker: the given players plus the current value if it is not among them. */
function withCurrent(players: MatchPlayer[], current: string): string[] {
  const ids = players.map(p => p.id)
  return ids.includes(current) ? ids : [current, ...ids]
}
