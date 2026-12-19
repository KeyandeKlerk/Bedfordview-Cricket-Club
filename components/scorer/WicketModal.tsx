'use client'
import { useDialogA11y } from '@/components/ui/useDialogA11y'
import { useState, type CSSProperties } from 'react'
import type { BallEvent, DismissalType, MatchPlayer } from '@/lib/cricket/types'
import { allowedDismissals, wicketBallFields, type WicketDelivery, type WicketRunsType } from '@/lib/cricket/wicketBall'
import { dismissalShortText } from '@/lib/cricket/localScorecard'

interface Props {
  strikerId: string
  nonStrikerId: string
  fieldingPlayers: MatchPlayer[]      // players on the fielding side
  isFreeHit: boolean
  playerName: (id: string) => string
  getBallsFaced: (playerId: string) => number
  /** The bowler of this ball, for the read-back on the confirm button ("Out — c Botha b Adams"). */
  bowlerId: string
  onConfirm: (args: {
    dismissalType: DismissalType
    dismissedPlayerId: string
    fielderId: string | null
    fielderSubstituteName: string | null
    fielder2Id: string | null
    fielder2SubstituteName: string | null
    /** The delivery's extras and the runs completed before a run out (see wicketBallFields). */
    ballFields: ReturnType<typeof wicketBallFields>
  }) => void
  onClose: () => void
}

type Step = 'type' | 'fielder' | 'fielder2' | 'confirm'

/** Dismissals recorded without a ball that are easy to tap by mistake: confirmed first. */
const CONFIRM_FIRST: DismissalType[] = ['retired_hurt', 'retired_out', 'timed_out']

export const ALL_DISMISSAL_TYPES: { type: DismissalType; label: string; needsFielder: boolean; noNullBowler: boolean }[] = [
  { type: 'bowled',            label: 'Bowled',           needsFielder: false, noNullBowler: true  },
  { type: 'caught',            label: 'Caught',           needsFielder: true,  noNullBowler: true  },
  { type: 'lbw',               label: 'LBW',              needsFielder: false, noNullBowler: true  },
  { type: 'run_out',           label: 'Run Out',          needsFielder: true,  noNullBowler: true  },
  { type: 'stumped',           label: 'Stumped',          needsFielder: true,  noNullBowler: true  },
  { type: 'hit_wicket',        label: 'Hit Wicket',       needsFielder: false, noNullBowler: true  },
  { type: 'handled_ball',      label: 'Handled Ball',     needsFielder: false, noNullBowler: false },
  { type: 'obstructing_field', label: 'Obstructing',      needsFielder: false, noNullBowler: false },
  { type: 'timed_out',         label: 'Timed Out',        needsFielder: false, noNullBowler: false },
  { type: 'retired_hurt',      label: 'Retired Hurt',     needsFielder: false, noNullBowler: false },
  { type: 'retired_out',       label: 'Retired Out',      needsFielder: false, noNullBowler: false },
]

/** The four dismissals scorers record most; the rest sit under "More…". */
export const TOP_DISMISSALS: DismissalType[] = ['bowled', 'caught', 'lbw', 'run_out']

function chipStyle(active: boolean): CSSProperties {
  return {
    flex: 1, padding: '10px 8px', minHeight: 44, borderRadius: 8, cursor: 'pointer', fontSize: 13, fontWeight: 600,
    background: active ? 'rgb(var(--c-red-brick) / 0.12)' : 'var(--surface)',
    border: active ? '2px solid var(--red)' : '1px solid var(--border)',
    color: active ? 'var(--red)' : 'var(--muted)',
  }
}

export default function WicketModal({
  strikerId,
  nonStrikerId,
  fieldingPlayers,
  isFreeHit,
  playerName,
  getBallsFaced,
  bowlerId,
  onConfirm,
  onClose,
}: Props) {
  const dialogRef = useDialogA11y<HTMLDivElement>(onClose)
  const [step, setStep] = useState<Step>('type')
  const [selectedType, setSelectedType] = useState<DismissalType | null>(null)
  const [isNonStrikerOut, setIsNonStrikerOut] = useState(false)
  const [delivery, setDelivery] = useState<WicketDelivery>('legal')
  const [runs, setRuns] = useState(0)
  const [runsType, setRunsType] = useState<WicketRunsType>('bat')
  const [fielderId, setFielderId] = useState<string | null>(null)
  const [substituteMode, setSubstituteMode] = useState(false)
  const [substituteName, setSubstituteName] = useState('')
  const [fielder2Id, setFielder2Id] = useState<string | null>(null)
  const [substitute2Mode, setSubstitute2Mode] = useState(false)
  const [substitute2Name, setSubstitute2Name] = useState('')

  const dismissedId = isNonStrikerOut ? nonStrikerId : strikerId

  const dismissedBalls = getBallsFaced(dismissedId)
  const allowed = allowedDismissals(delivery, isFreeHit)
  const restricted = delivery !== 'legal' || isFreeHit
  const [moreOpen, setMoreOpen] = useState(false)
  const showMore = moreOpen || restricted
  const availableTypes = delivery !== 'legal' || isFreeHit
    ? ALL_DISMISSAL_TYPES.filter(d => allowed.includes(d.type))
    : dismissedBalls > 0
      ? ALL_DISMISSAL_TYPES.filter(d => d.type !== 'timed_out')
      : ALL_DISMISSAL_TYPES

  const typeButtonStyle: CSSProperties = {
    padding: '13px 14px', minHeight: 48, borderRadius: 8, fontSize: 14, fontWeight: 600,
    textAlign: 'left', background: 'var(--surface)', border: '1px solid var(--border)',
    color: 'var(--text)', cursor: 'pointer',
  }

  /** Every confirm path goes through here so the delivery and runs always travel with the dismissal. */
  function confirm(args: Omit<Parameters<Props['onConfirm']>[0], 'ballFields' | 'dismissedPlayerId'>) {
    onConfirm({
      ...args,
      dismissedPlayerId: dismissedId,
      ballFields: wicketBallFields({ delivery, dismissal: args.dismissalType, runs, runsType }),
    })
    onClose()
  }

  const keeperId = fieldingPlayers.find(p => p.is_keeper)?.id ?? null

  /** The confirm button reads the dismissal back, worded as on the scorecard. */
  function readBack(withSecond: boolean): string {
    const sub = (on: boolean, name: string) => (on ? name.trim() || null : null)
    return `Out — ${dismissalShortText({
      dismissal_type: selectedType, bowler_id: bowlerId,
      fielder_id: substituteMode ? null : fielderId, fielder_substitute_name: sub(substituteMode, substituteName),
      fielder2_id: withSecond && !substitute2Mode ? fielder2Id : null,
      fielder2_substitute_name: withSecond ? sub(substitute2Mode, substitute2Name) : null,
    } as BallEvent, playerName)}`
  }

  function handleSelectType(type: DismissalType) {
    setSelectedType(type)
    const meta = ALL_DISMISSAL_TYPES.find(d => d.type === type)!

    if (meta.needsFielder) {
      // Pre-select keeper for stumped
      if (type === 'stumped' && keeperId) setFielderId(keeperId)
      setStep('fielder')
    } else if (CONFIRM_FIRST.includes(type)) {
      // Retirements / timed out end an innings slot without a ball: ask before recording (P2-19).
      setStep('confirm')
    } else {
      confirm({ dismissalType: type, fielderId: null, fielderSubstituteName: null, fielder2Id: null, fielder2SubstituteName: null })
    }
  }

  function handleConfirmFielder() {
    if (!selectedType) return
    if (selectedType === 'run_out') {
      setStep('fielder2')
      return
    }
    confirm({
      dismissalType: selectedType,
      fielderId: substituteMode ? null : fielderId,
      fielderSubstituteName: substituteMode ? substituteName.trim() || null : null,
      fielder2Id: null,
      fielder2SubstituteName: null,
    })
  }

  function handleConfirmFielder2() {
    if (!selectedType) return
    confirm({
      dismissalType: selectedType,
      fielderId: substituteMode ? null : fielderId,
      fielderSubstituteName: substituteMode ? substituteName.trim() || null : null,
      fielder2Id: substitute2Mode ? null : fielder2Id,
      fielder2SubstituteName: substitute2Mode ? substitute2Name.trim() || null : null,
    })
  }

  function confirmNoFielder() {
    if (!selectedType) return
    confirm({ dismissalType: selectedType, fielderId: null, fielderSubstituteName: null, fielder2Id: null, fielder2SubstituteName: null })
  }

  return (
    <>
      <style>{`
        .wicket-overlay {
          position: fixed; inset: 0; background: rgba(0,0,0,0.85);
          display: flex; align-items: center; justify-content: center;
          z-index: 1000; padding: 16px;
        }
        .wicket-panel {
          background: var(--panel);
          border: 1px solid rgb(var(--c-red-brick) / 0.4);
          border-radius: 12px;
          padding: 24px 24px 20px;
          width: 100%;
          max-width: 440px;
          box-shadow: 0 8px 40px rgb(var(--c-red-brick) / 0.15);
          max-height: 90vh;
          overflow-y: auto;
        }
        @media (max-width: 600px) {
          .wicket-overlay { align-items: flex-end; padding: 0; }
          .wicket-panel {
            border-bottom-left-radius: 0;
            border-bottom-right-radius: 0;
            padding: 20px 20px 32px;
            max-height: 92vh;
          }
        }
      `}</style>
      <div className="wicket-overlay" onClick={onClose}>
      <div className="wicket-panel" ref={dialogRef} role="dialog" aria-modal="true" aria-label="Record a wicket" tabIndex={-1} onClick={e => e.stopPropagation()}>
        {/* Drag handle — mobile bottom sheet affordance */}
        <div style={{ width: 40, height: 4, borderRadius: 2, background: 'rgb(var(--c-red-brick) / 0.3)', margin: '0 auto 16px' }} />
        {isFreeHit && (
          <div style={{ background: 'rgb(var(--c-lime) / 0.1)', border: '1px solid var(--lime)', borderRadius: 6, padding: '8px 12px', marginBottom: 16, fontSize: 13, color: 'var(--lime)', fontWeight: 600 }}>
            FREE HIT — only run-out is allowed
          </div>
        )}

        {step === 'type' && (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20 }}>
              <div style={{ width: 36, height: 36, borderRadius: 8, background: 'rgb(var(--c-red-brick) / 0.15)', border: '1px solid var(--red)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'var(--font-display)', fontWeight: 900, fontSize: 18, color: 'var(--red)' }}>W</div>
              <h3 style={{ fontFamily: 'var(--font-display)', fontSize: 22, fontWeight: 900, textTransform: 'uppercase', color: 'var(--red)', margin: 0 }}>
                Wicket
              </h3>
            </div>

            {/* Who's dismissed */}
            <div style={{ marginBottom: 18 }}>
              <div style={{ fontSize: 11, color: 'var(--dim)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 8 }}>Dismissed</div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  onClick={() => setIsNonStrikerOut(false)}
                  style={{
                    flex: 1, padding: '12px 14px', minHeight: 56, borderRadius: 8, cursor: 'pointer', fontSize: 14, fontWeight: 600, textAlign: 'left',
                    background: !isNonStrikerOut ? 'rgb(var(--c-red-brick) / 0.12)' : 'var(--surface)',
                    border: !isNonStrikerOut ? '2px solid var(--red)' : '1px solid var(--border)',
                    color: !isNonStrikerOut ? 'var(--red)' : 'var(--muted)',
                  }}
                >
                  <div style={{ fontSize: 11, color: 'inherit', opacity: 0.7, marginBottom: 3, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Striker *</div>
                  <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{playerName(strikerId)}</div>
                </button>
                <button
                  onClick={() => setIsNonStrikerOut(true)}
                  style={{
                    flex: 1, padding: '12px 14px', minHeight: 56, borderRadius: 8, cursor: 'pointer', fontSize: 14, fontWeight: 600, textAlign: 'left',
                    background: isNonStrikerOut ? 'rgb(var(--c-red-brick) / 0.12)' : 'var(--surface)',
                    border: isNonStrikerOut ? '2px solid var(--red)' : '1px solid var(--border)',
                    color: isNonStrikerOut ? 'var(--red)' : 'var(--muted)',
                  }}
                >
                  <div style={{ fontSize: 11, color: 'inherit', opacity: 0.7, marginBottom: 3, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Non-striker</div>
                  <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{playerName(nonStrikerId)}</div>
                </button>
              </div>
            </div>

            {/* What was bowled, and runs completed before a run out */}
            <div style={{ marginBottom: 18 }}>
              <div id="wicket-delivery-label" style={{ fontSize: 11, color: 'var(--dim)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 8 }}>Delivery</div>
              <div role="group" aria-labelledby="wicket-delivery-label" style={{ display: 'flex', gap: 8 }}>
                {([['legal', 'Legal ball'], ['wide', 'Wide'], ['no_ball', 'No ball']] as const).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={delivery === value}
                    onClick={() => setDelivery(value)}
                    style={chipStyle(delivery === value)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div id="wicket-runs-label" style={{ fontSize: 11, color: 'var(--dim)', textTransform: 'uppercase', letterSpacing: '0.06em', margin: '14px 0 8px' }}>
                Runs completed (run out only)
              </div>
              <div role="group" aria-labelledby="wicket-runs-label" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {[0, 1, 2, 3, 4].map(n => (
                  <button
                    key={n}
                    type="button"
                    aria-pressed={runs === n}
                    aria-label={`${n} run${n === 1 ? '' : 's'} completed`}
                    onClick={() => setRuns(n)}
                    style={{ ...chipStyle(runs === n), flex: '0 0 auto', minWidth: 48 }}
                  >
                    {n}
                  </button>
                ))}
              </div>
              {runs > 0 && delivery !== 'wide' && (
                <div role="group" aria-label="Runs were" style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                  {([['bat', 'Off the bat'], ['bye', 'Byes'], ['leg_bye', 'Leg byes']] as const).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={runsType === value}
                      onClick={() => setRunsType(value)}
                      style={chipStyle(runsType === value)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
              {delivery === 'wide' && runs > 0 && (
                <p style={{ fontSize: 12, color: 'var(--muted)', margin: '8px 0 0' }}>Runs off a wide are all extras (wides).</p>
              )}
            </div>

            <div style={{ fontSize: 11, color: 'var(--dim)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 8 }}>Dismissal type</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              {ALL_DISMISSAL_TYPES.filter(d => TOP_DISMISSALS.includes(d.type)).map(({ type, label }) => {
                const ok = allowed.includes(type)
                return (
                  <button
                    key={type}
                    onClick={() => handleSelectType(type)}
                    disabled={!ok}
                    title={ok ? undefined : 'Not possible off this delivery'}
                    style={{ ...typeButtonStyle, opacity: ok ? 1 : 0.4, cursor: ok ? 'pointer' : 'not-allowed' }}
                  >
                    {label}
                  </button>
                )
              })}
            </div>
            {!restricted && (
              <button
                type="button"
                aria-expanded={showMore}
                onClick={() => setMoreOpen(o => !o)}
                style={{ ...typeButtonStyle, width: '100%', marginTop: 8, textAlign: 'center', color: 'var(--muted)' }}
              >
                More…
              </button>
            )}
            {showMore && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 8 }}>
                {availableTypes.filter(d => !TOP_DISMISSALS.includes(d.type)).map(({ type, label }) => (
                  <button key={type} onClick={() => handleSelectType(type)} style={typeButtonStyle}>
                    {label}
                  </button>
                ))}
              </div>
            )}

            <button
              onClick={onClose}
              style={{ width: '100%', marginTop: 16, padding: '11px', minHeight: 44, borderRadius: 8, background: 'transparent', border: '1px solid var(--border)', color: 'var(--muted)', cursor: 'pointer', fontSize: 14 }}
            >
              Cancel
            </button>
          </>
        )}

        {step === 'confirm' && selectedType && (
          <>
            <h3 style={{ fontFamily: 'var(--font-display)', fontSize: 20, fontWeight: 900, textTransform: 'uppercase', color: 'var(--red)', margin: '0 0 10px' }}>
              {ALL_DISMISSAL_TYPES.find(d => d.type === selectedType)?.label}?
            </h3>
            <p style={{ fontSize: 14, color: 'var(--muted)', margin: '0 0 18px', lineHeight: 1.5 }}>
              Record <strong style={{ color: 'var(--text)' }}>{playerName(dismissedId)}</strong> as {ALL_DISMISSAL_TYPES.find(d => d.type === selectedType)?.label.toLowerCase()}.
              {selectedType === 'retired_hurt' ? ' Not a wicket; they may resume their innings later.' : ' This counts as a wicket.'} No ball is bowled.
            </p>
            <div style={{ display: 'flex', gap: 10 }}>
              <button onClick={() => { setStep('type'); setSelectedType(null) }}
                style={{ flex: 1, minHeight: 48, borderRadius: 8, background: 'transparent', border: '1px solid var(--border)', color: 'var(--muted)', cursor: 'pointer', fontSize: 14 }}>
                Back
              </button>
              <button onClick={confirmNoFielder}
                style={{ flex: 2, minHeight: 48, borderRadius: 8, background: 'rgb(var(--c-red-brick) / 0.15)', border: '1px solid var(--red)', color: 'var(--red)', cursor: 'pointer', fontSize: 14, fontWeight: 700 }}>
                Confirm
              </button>
            </div>
          </>
        )}

        {step === 'fielder' && selectedType && (
          <>
            <div style={{ marginBottom: 18 }}>
              <h3 style={{ fontFamily: 'var(--font-display)', fontSize: 20, fontWeight: 900, textTransform: 'uppercase', color: 'var(--red)', margin: '0 0 4px' }}>
                {selectedType === 'caught' ? 'Caught by' : selectedType === 'stumped' ? 'Stumped by' : 'Run out by'}
              </h3>
              <p style={{ color: 'var(--muted)', fontSize: 13, margin: 0 }}>
                <span style={{ color: 'var(--text)', fontWeight: 600 }}>{playerName(dismissedId)}</span>
                {' — '}{selectedType.replace(/_/g, ' ')}
              </p>
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', marginBottom: 14, padding: '10px 12px', borderRadius: 8, background: 'var(--surface)', border: '1px solid var(--border)' }}>
              <input
                type="checkbox"
                checked={substituteMode}
                onChange={e => setSubstituteMode(e.target.checked)}
                style={{ accentColor: 'var(--lime)', width: 16, height: 16 }}
              />
              <span style={{ fontSize: 14, fontWeight: 500 }}>Substitute fielder</span>
            </label>

            {substituteMode ? (
              <input
                type="text"
                aria-label="Substitute fielder name" placeholder="Substitute fielder name"
                value={substituteName}
                onChange={e => setSubstituteName(e.target.value)}
                autoFocus
                style={{
                  width: '100%', padding: '10px 14px', marginBottom: 14,
                  background: 'var(--surface)', border: '1px solid var(--border)',
                  borderRadius: 8, color: 'var(--text)', fontSize: 14, boxSizing: 'border-box',
                }}
              />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: '40vh', overflowY: 'auto', marginBottom: 14 }}>
                {fieldingPlayers.map(p => (
                  <button
                    key={p.id}
                    onClick={() => setFielderId(p.id)}
                    style={{
                      padding: '13px 14px', borderRadius: 8, cursor: 'pointer', fontSize: 15, fontWeight: 600,
                      textAlign: 'left', display: 'flex', alignItems: 'center', gap: 8,
                      minHeight: 50,
                      background: fielderId === p.id ? 'rgb(var(--c-lime) / 0.1)' : 'var(--surface)',
                      border: fielderId === p.id ? '1px solid var(--lime)' : '1px solid var(--border)',
                      color: fielderId === p.id ? 'var(--lime)' : 'var(--text)',
                    }}
                  >
                    {p.is_keeper && <span style={{ fontSize: 13, opacity: 0.7 }}>†</span>}
                    {p.is_captain && <span style={{ fontSize: 11, color: 'var(--gold)', fontWeight: 700 }}>(C)</span>}
                    {playerName(p.id)}
                    {fielderId === p.id && <span style={{ marginLeft: 'auto', fontSize: 16 }}>✓</span>}
                  </button>
                ))}
              </div>
            )}

            <div style={{ display: 'flex', gap: 8 }}>
              <button
                onClick={() => {
                  setStep('type')
                  setFielderId(null)
                  setSubstituteMode(false)
                  setSubstituteName('')
                }}
                style={{ flex: 1, padding: '14px', borderRadius: 8, background: 'transparent', border: '1px solid var(--border)', color: 'var(--muted)', cursor: 'pointer', fontSize: 15, fontWeight: 600, minHeight: 52 }}
              >
                Back
              </button>
              <button
                onClick={handleConfirmFielder}
                disabled={!substituteMode && !fielderId}
                style={{
                  flex: 2, padding: '14px', borderRadius: 8, cursor: 'pointer', fontSize: 15, fontWeight: 700,
                  minHeight: 52,
                  background: (!substituteMode && !fielderId) ? 'rgb(var(--c-lime) / 0.05)' : 'rgb(var(--c-lime) / 0.15)',
                  border: '1px solid var(--lime)', color: 'var(--lime)',
                  opacity: (!substituteMode && !fielderId) ? 0.4 : 1,
                }}
              >
                {selectedType === 'run_out' ? 'Next →' : (!substituteMode && !fielderId) ? 'Choose the fielder' : readBack(false)}
              </button>
            </div>
          </>
        )}

        {step === 'fielder2' && (
          <>
            <div style={{ marginBottom: 18 }}>
              <h3 style={{ fontFamily: 'var(--font-display)', fontSize: 20, fontWeight: 900, textTransform: 'uppercase', color: 'var(--red)', margin: '0 0 4px' }}>
                Second fielder
              </h3>
              <p style={{ color: 'var(--muted)', fontSize: 13, margin: 0 }}>Optional — select if a second player was involved in the run-out</p>
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', marginBottom: 14, padding: '10px 12px', borderRadius: 8, background: 'var(--surface)', border: '1px solid var(--border)' }}>
              <input
                type="checkbox"
                checked={substitute2Mode}
                onChange={e => setSubstitute2Mode(e.target.checked)}
                style={{ accentColor: 'var(--lime)', width: 16, height: 16 }}
              />
              <span style={{ fontSize: 14, fontWeight: 500 }}>Substitute fielder</span>
            </label>

            {substitute2Mode ? (
              <input
                type="text"
                aria-label="Second substitute fielder name" placeholder="Substitute fielder name"
                value={substitute2Name}
                onChange={e => setSubstitute2Name(e.target.value)}
                autoFocus
                style={{
                  width: '100%', padding: '10px 14px', marginBottom: 14,
                  background: 'var(--surface)', border: '1px solid var(--border)',
                  borderRadius: 8, color: 'var(--text)', fontSize: 14, boxSizing: 'border-box',
                }}
              />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: '40vh', overflowY: 'auto', marginBottom: 14 }}>
                {fieldingPlayers.map(p => (
                  <button
                    key={p.id}
                    onClick={() => setFielder2Id(prev => prev === p.id ? null : p.id)}
                    style={{
                      padding: '13px 14px', borderRadius: 8, cursor: 'pointer', fontSize: 15, fontWeight: 600,
                      textAlign: 'left', display: 'flex', alignItems: 'center', gap: 8,
                      minHeight: 50,
                      background: fielder2Id === p.id ? 'rgb(var(--c-lime) / 0.1)' : 'var(--surface)',
                      border: fielder2Id === p.id ? '1px solid var(--lime)' : '1px solid var(--border)',
                      color: fielder2Id === p.id ? 'var(--lime)' : 'var(--text)',
                    }}
                  >
                    {p.is_keeper && <span style={{ fontSize: 13, opacity: 0.7 }}>†</span>}
                    {p.is_captain && <span style={{ fontSize: 11, color: 'var(--gold)', fontWeight: 700 }}>(C)</span>}
                    {playerName(p.id)}
                    {fielder2Id === p.id && <span style={{ marginLeft: 'auto', fontSize: 16 }}>✓</span>}
                  </button>
                ))}
              </div>
            )}

            <div style={{ display: 'flex', gap: 8 }}>
              <button
                onClick={() => { setStep('fielder'); setFielder2Id(null); setSubstitute2Mode(false); setSubstitute2Name('') }}
                style={{ flex: 1, padding: '14px', borderRadius: 8, background: 'transparent', border: '1px solid var(--border)', color: 'var(--muted)', cursor: 'pointer', fontSize: 15, fontWeight: 600, minHeight: 52 }}
              >
                Back
              </button>
              <button
                onClick={handleConfirmFielder2}
                style={{ flex: 2, padding: '14px', borderRadius: 8, cursor: 'pointer', fontSize: 15, fontWeight: 700, minHeight: 52, background: 'rgb(var(--c-lime) / 0.15)', border: '1px solid var(--lime)', color: 'var(--lime)' }}
              >
                {fielder2Id || (substitute2Mode && substitute2Name.trim()) ? readBack(true) : 'Skip — no second fielder'}
              </button>
            </div>
          </>
        )}
      </div>
      </div>
    </>
  )
}
