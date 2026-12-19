'use client'
import { useId, useState } from 'react'
import { useDialogA11y } from '@/components/ui/useDialogA11y'
import type { BallEvent, DismissalType, MatchPlayer } from '@/lib/cricket/types'
import { allowedDismissals, wicketBallFields, type WicketDelivery, type WicketRunsType } from '@/lib/cricket/wicketBall'
import { dismissalShortText } from '@/lib/cricket/localScorecard'
import type { ArmedExtra } from './armedExtra'
import s from './sheet.module.css'
import w from './wicket.module.css'

interface Props {
  strikerId: string
  nonStrikerId: string
  fieldingPlayers: MatchPlayer[]      // players on the fielding side
  isFreeHit: boolean
  playerName: (id: string) => string
  getBallsFaced: (playerId: string) => number
  /** The bowler of this ball (subtitle and read-back: "Ann Lee c Botha b Adams"). */
  bowlerId: string
  /** An extra armed on the pad when Wicket was tapped: the sheet applies it (stumped off a wide). */
  armed?: ArmedExtra | null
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

type Step = 'type' | 'fielder' | 'runs' | 'confirm'

/** Dismissals recorded without a ball that are easy to tap by mistake: confirmed first. */
const CONFIRM_FIRST: DismissalType[] = ['retired_hurt', 'retired_out', 'timed_out']

export const ALL_DISMISSAL_TYPES: { type: DismissalType; label: string; needsFielder: boolean; noNullBowler: boolean }[] = [
  { type: 'bowled',            label: 'Bowled',        needsFielder: false, noNullBowler: true  },
  { type: 'caught',            label: 'Caught',        needsFielder: true,  noNullBowler: true  },
  { type: 'lbw',               label: 'LBW',           needsFielder: false, noNullBowler: true  },
  { type: 'run_out',           label: 'Run out',       needsFielder: true,  noNullBowler: true  },
  { type: 'stumped',           label: 'Stumped',       needsFielder: true,  noNullBowler: true  },
  { type: 'hit_wicket',        label: 'Hit wicket',    needsFielder: false, noNullBowler: true  },
  { type: 'handled_ball',      label: 'Handled ball',  needsFielder: false, noNullBowler: false },
  { type: 'obstructing_field', label: 'Obstructing',   needsFielder: false, noNullBowler: false },
  { type: 'timed_out',         label: 'Timed out',     needsFielder: false, noNullBowler: false },
  { type: 'retired_hurt',      label: 'Retired hurt',  needsFielder: false, noNullBowler: false },
  { type: 'retired_out',       label: 'Retired out',   needsFielder: false, noNullBowler: false },
]

/** The grid (redesign §6.4): these five, then "Other…" for the rest. */
export const TOP_DISMISSALS: DismissalType[] = ['bowled', 'caught', 'lbw', 'run_out', 'stumped']

const label = (t: DismissalType) => ALL_DISMISSAL_TYPES.find(d => d.type === t)!.label

/** An armed extra as the wicket's delivery and runs type. */
function fromArmed(armed: ArmedExtra | null | undefined): { delivery: WicketDelivery; runsType: WicketRunsType } {
  if (armed === 'wide' || armed === 'no_ball') return { delivery: armed, runsType: 'bat' }
  if (armed === 'bye' || armed === 'leg_bye') return { delivery: 'legal', runsType: armed }
  return { delivery: 'legal', runsType: 'bat' }
}

/**
 * The wicket sheet (redesign §6.4): who is out, how (only what this ball allows, from allowedDismissals), then for
 * caught / stumped one tap on the fielder, for a run out the fielder and the runs completed. Bowled, LBW and the like
 * record at once. A read-back line builds the dismissal as it is entered. The next batter is chosen in the picker
 * that follows (one tap; it cannot be cancelled, only undone).
 */
export default function WicketModal({
  strikerId, nonStrikerId, fieldingPlayers, isFreeHit, playerName, getBallsFaced, bowlerId, armed = null, onConfirm, onClose,
}: Props) {
  const dialogRef = useDialogA11y<HTMLDivElement>(onClose)
  const uid = useId()
  const start = fromArmed(armed)
  const [step, setStep] = useState<Step>('type')
  const [selectedType, setSelectedType] = useState<DismissalType | null>(null)
  const [isNonStrikerOut, setIsNonStrikerOut] = useState(false)
  const [delivery, setDelivery] = useState<WicketDelivery>(start.delivery)
  const [runsType, setRunsType] = useState<WicketRunsType>(start.runsType)
  const [otherOpen, setOtherOpen] = useState(false)
  const [fielderId, setFielderId] = useState<string | null>(null)
  const [substituteMode, setSubstituteMode] = useState(false)
  const [substituteName, setSubstituteName] = useState('')
  const [fielder2, setFielder2] = useState<string>('') // '' none, 'sub' substitute, else a player id
  const [substitute2Name, setSubstitute2Name] = useState('')

  const dismissedId = isNonStrikerOut ? nonStrikerId : strikerId
  const allowed = allowedDismissals(delivery, isFreeHit)
  const restricted = delivery !== 'legal' || isFreeHit
  const others = ALL_DISMISSAL_TYPES
    .filter(d => !TOP_DISMISSALS.includes(d.type))
    .filter(d => restricted ? allowed.includes(d.type) : d.type !== 'timed_out' || getBallsFaced(dismissedId) === 0)
  const showOther = otherOpen || (restricted && others.length > 0)
  const keeperId = fieldingPlayers.find(p => p.is_keeper)?.id ?? null
  // Keeper first for stumped; otherwise the side as listed.
  const fielders = selectedType === 'stumped' && keeperId
    ? [...fieldingPlayers.filter(p => p.id === keeperId), ...fieldingPlayers.filter(p => p.id !== keeperId)]
    : fieldingPlayers

  const subName = (on: boolean, name: string) => (on ? name.trim() || null : null)
  const f1 = { id: substituteMode ? null : fielderId, sub: subName(substituteMode, substituteName) }
  const f2 = { id: fielder2 && fielder2 !== 'sub' ? fielder2 : null, sub: fielder2 === 'sub' ? substitute2Name.trim() || null : null }

  /** "Ann Lee c Carl Botha b Ben Adams", as it is built. */
  function readBack(type: DismissalType | null, fid: string | null = f1.id, fsub: string | null = f1.sub): string {
    if (!type) return `${playerName(dismissedId)} out`
    // A fielding dismissal before its fielder is chosen: just the kind ("Ann Lee run out").
    const meta = ALL_DISMISSAL_TYPES.find(d => d.type === type)!
    if (meta.needsFielder && step === 'fielder') return `${playerName(dismissedId)} ${meta.label.toLowerCase()}`
    return `${playerName(dismissedId)} ${dismissalShortText({
      dismissal_type: type, bowler_id: bowlerId, fielder_id: fid, fielder_substitute_name: fsub,
      fielder2_id: type === 'run_out' ? f2.id : null, fielder2_substitute_name: type === 'run_out' ? f2.sub : null,
    } as BallEvent, playerName)}`
  }

  /** Every record goes through here so the delivery and runs always travel with the dismissal. */
  function record(type: DismissalType, fid: string | null, fsub: string | null, runs = 0, withSecond = false) {
    onConfirm({
      dismissalType: type,
      dismissedPlayerId: dismissedId,
      fielderId: fid,
      fielderSubstituteName: fsub,
      fielder2Id: withSecond ? f2.id : null,
      fielder2SubstituteName: withSecond ? f2.sub : null,
      ballFields: wicketBallFields({ delivery, dismissal: type, runs, runsType }),
    })
    onClose()
  }

  function chooseType(type: DismissalType) {
    setSelectedType(type)
    const meta = ALL_DISMISSAL_TYPES.find(d => d.type === type)!
    if (meta.needsFielder) setStep('fielder')
    else if (CONFIRM_FIRST.includes(type)) setStep('confirm') // retirements / timed out: no ball is bowled, ask first (P2-19)
    else record(type, null, null)
  }

  function chooseFielder(id: string | null, sub: string | null) {
    if (!selectedType) return
    setFielderId(id)
    if (selectedType === 'run_out') { setStep('runs'); return }
    record(selectedType, id, sub)
  }

  const back = () => { setStep('type'); setSelectedType(null); setFielderId(null); setSubstituteMode(false); setSubstituteName(''); setFielder2(''); setSubstitute2Name('') }
  const toggle = (on: boolean) => ({ 'aria-pressed': on, className: `${w.chip} ${on ? w.on : ''}` })

  return (
    <div className={s.overlay} onClick={onClose}>
      <div className={s.sheet} ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby={`${uid}-t`} tabIndex={-1} onClick={e => e.stopPropagation()}>
        <div className={s.handle} />
        <div className={s.head}>
          <h2 id={`${uid}-t`} className={`${s.title} ${w.title}`}>Wicket</h2>
          <p className={s.subtitle}>Bowler: {playerName(bowlerId)}</p>
        </div>
        <div className={w.body}>
          {isFreeHit && <p className={w.note} role="note">Free hit: only a run out (or obstructing, handled ball) is possible.</p>}
          <p className={w.readback} aria-live="polite" data-testid="wicket-readback">{readBack(selectedType)}</p>

          {step === 'type' && (
            <>
              <div className={w.section}>
                <h3 className={w.label} id={`${uid}-who`}>Who&apos;s out</h3>
                <div role="group" aria-labelledby={`${uid}-who`} className={w.two}>
                  <button type="button" {...toggle(!isNonStrikerOut)} onClick={() => setIsNonStrikerOut(false)}>
                    <span className={w.chipName}>{playerName(strikerId)}</span><span className={w.chipNote}>striker</span>
                  </button>
                  <button type="button" {...toggle(isNonStrikerOut)} onClick={() => setIsNonStrikerOut(true)}>
                    <span className={w.chipName}>{playerName(nonStrikerId)}</span><span className={w.chipNote}>non-striker</span>
                  </button>
                </div>
              </div>

              <div className={w.section}>
                <h3 className={w.label} id={`${uid}-del`}>Delivery</h3>
                <div role="group" aria-labelledby={`${uid}-del`} className={w.three}>
                  {([['legal', 'Legal ball'], ['wide', 'Wide'], ['no_ball', 'No ball']] as const).map(([v, l]) => (
                    <button key={v} type="button" {...toggle(delivery === v)} onClick={() => setDelivery(v)}>{l}</button>
                  ))}
                </div>
              </div>

              <div className={w.section}>
                <h3 className={w.label}>How out</h3>
                <div className={w.grid}>
                  {TOP_DISMISSALS.map(t => {
                    const ok = allowed.includes(t)
                    return (
                      <button key={t} type="button" className={w.how} onClick={() => chooseType(t)} disabled={!ok}
                        title={ok ? undefined : 'Not possible off this ball'}>{label(t)}</button>
                    )
                  })}
                  {!restricted || others.length > 0 ? (
                    <button type="button" className={w.how} aria-expanded={showOther} onClick={() => setOtherOpen(o => !o)} disabled={restricted}>Other…</button>
                  ) : null}
                </div>
                {showOther && others.length > 0 && (
                  <div className={w.grid} style={{ marginTop: 8 }}>
                    {others.map(d => <button key={d.type} type="button" className={w.how} onClick={() => chooseType(d.type)}>{d.label}</button>)}
                  </div>
                )}
              </div>
            </>
          )}

          {step === 'confirm' && selectedType && (
            <div className={w.section}>
              <h3 className={w.label}>{label(selectedType)}?</h3>
              <p className={w.text}>
                Record <strong>{playerName(dismissedId)}</strong> as {label(selectedType).toLowerCase()}.
                {selectedType === 'retired_hurt' ? ' Not a wicket; they may resume their innings later.' : ' This counts as a wicket.'} No ball is bowled.
              </p>
              <button type="button" className={w.primary} onClick={() => record(selectedType, null, null)}>Record {label(selectedType).toLowerCase()}</button>
            </div>
          )}

          {step === 'fielder' && selectedType && (
            <div className={w.section}>
              <h3 className={w.label}>{selectedType === 'caught' ? 'Caught by' : selectedType === 'stumped' ? 'Stumped by' : 'Run out by'}</h3>
              <label className={w.subToggle}>
                <input type="checkbox" checked={substituteMode} onChange={e => setSubstituteMode(e.target.checked)} />
                <span>Substitute fielder</span>
              </label>
              {substituteMode ? (
                <div className={w.subRow}>
                  <input type="text" className={w.input} aria-label="Substitute fielder name" placeholder="Substitute fielder name"
                    value={substituteName} onChange={e => setSubstituteName(e.target.value)} autoFocus />
                  <button type="button" className={w.primary} onClick={() => chooseFielder(null, substituteName.trim() || null)}>
                    {selectedType === 'run_out' ? 'Next' : 'Record'}
                  </button>
                </div>
              ) : (
                <ul className={s.list} aria-label="Fielders">
                  {fielders.map(p => (
                    <li key={p.id}>
                      <button type="button" className={s.row} onClick={() => chooseFielder(p.id, null)}
                        data-suggested={selectedType === 'stumped' && p.id === keeperId ? true : undefined}>
                        <span className={s.rowName}>
                          {playerName(p.id)}
                          {(p.is_captain || p.is_keeper) && <span aria-hidden className={s.mark}>{p.is_captain ? '(c)' : ''}{p.is_keeper ? ' (wk)' : ''}</span>}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {step === 'runs' && selectedType === 'run_out' && (
            <div className={w.section}>
              <h3 className={w.label} id={`${uid}-runs`}>Runs completed before the run out</h3>
              {delivery !== 'wide' && (
                <div role="group" aria-label="The runs were" className={w.three} style={{ marginBottom: 8 }}>
                  {([['bat', 'Off the bat'], ['bye', 'Byes'], ['leg_bye', 'Leg byes']] as const).map(([v, l]) => (
                    <button key={v} type="button" {...toggle(runsType === v)} onClick={() => setRunsType(v)}>{l}</button>
                  ))}
                </div>
              )}
              <div className={w.field}>
                <label htmlFor={`${uid}-f2`} className={w.label}>Second fielder (optional)</label>
                <select id={`${uid}-f2`} className={w.input} value={fielder2} onChange={e => setFielder2(e.target.value)}>
                  <option value="">None</option>
                  {fieldingPlayers.filter(p => p.id !== fielderId).map(p => <option key={p.id} value={p.id}>{playerName(p.id)}</option>)}
                  <option value="sub">Substitute…</option>
                </select>
                {fielder2 === 'sub' && (
                  <input type="text" className={w.input} aria-label="Second substitute fielder name" placeholder="Substitute fielder name"
                    value={substitute2Name} onChange={e => setSubstitute2Name(e.target.value)} />
                )}
              </div>
              <div role="group" aria-labelledby={`${uid}-runs`} className={w.runs}>
                {[0, 1, 2, 3, 4].map(n => (
                  <button key={n} type="button" className={w.how} aria-label={`${n} run${n === 1 ? '' : 's'} completed`}
                    onClick={() => record('run_out', f1.id, f1.sub, n, true)}>{n}</button>
                ))}
              </div>
              {delivery === 'wide' && <p className={w.text}>Runs off a wide are all extras (wides).</p>}
            </div>
          )}
        </div>

        <div className={s.footer}>
          {step === 'type'
            ? <button type="button" className={s.quietBtn} onClick={onClose}>Cancel</button>
            : <button type="button" className={s.quietBtn} onClick={back}>Back</button>}
        </div>
      </div>
    </div>
  )
}
