'use client'
import { useId, useState } from 'react'
import { useDialogA11y } from '@/components/ui/useDialogA11y'
import { dlsTarget } from '@/lib/cricket/dls'
import { minOversForResult, rainContext, stoppedTarget } from './rain'
import s from './sheet.module.css'

type Step = 'menu' | 'shorten' | 'pause' | 'stop'

interface Props {
  inningsNumber: number
  battingName: string
  runs: number
  wickets: number
  legalBalls: number
  oversText: string
  /** Overs this innings is set to now (total_overs_override, else the match's). */
  oversNow: number
  /** The match's overs per innings (the most a revision may give). */
  oversPerInnings: number
  target: number | null
  /** Innings 1's score and the overs it had (second innings only; null while unknown). */
  team1: { score: number; overs: number } | null
  /** Why a write is off right now (offline, read-only), or null. */
  disabledReason: string | null
  busy?: boolean
  onClose: () => void
  /** First innings: revise_innings with fewer overs. */
  onShorten: (overs: number) => Promise<boolean>
  /** Second innings: revise_innings with the chase's new overs and target (DLS unless the umpires gave one). */
  onReviseTarget: (overs: number, target: number, isDls: boolean) => Promise<boolean>
  /** No more play, second innings with enough overs: the target at the stop, then end the innings (the review follows). */
  onDlsResult: (overs: number, target: number) => Promise<boolean>
  /** No more play without a result: abandon_match. */
  onAbandon: (reason: string) => Promise<boolean>
}

/**
 * Rain or bad light (redesign §6.9, B7): one flow from More… (and the end-innings reasons). Shorten the innings
 * (the revised target shows before saving), pause (nothing changes) or no more play today (a DLS result when the
 * chase has faced enough overs, else the match is abandoned).
 */
export default function RainSheet(p: Props) {
  const uid = useId()
  const dialogRef = useDialogA11y<HTMLDivElement>(p.onClose)
  const [step, setStep] = useState<Step>('menu')
  const chase = p.inningsNumber >= 2
  const startedOvers = Math.max(1, Math.ceil(p.legalBalls / 6))
  const [overs, setOvers] = useState(String(chase ? Math.max(startedOvers, p.oversNow) : Math.max(startedOvers, p.oversNow - 1)))
  const [manual, setManual] = useState('')
  const oversN = parseInt(overs, 10)
  const oversOk = Number.isInteger(oversN) && oversN >= startedOvers && oversN <= p.oversPerInnings
  // Shortening the first innings means fewer overs than now.
  const shortenOk = oversOk && (chase || oversN < p.oversNow)
  const dls = chase && p.team1 && oversOk ? dlsTarget(p.team1.score, p.team1.overs, oversN) : null
  const minOvers = minOversForResult(p.oversPerInnings)
  const resultPossible = chase && !!p.team1 && p.legalBalls >= minOvers * 6
  const stopTarget = resultPossible ? stoppedTarget(p.team1!.score, p.team1!.overs, p.legalBalls) : null
  const off = p.disabledReason
  const title = step === 'menu' ? 'Rain or bad light' : step === 'shorten' ? 'Shorten the innings' : step === 'pause' ? 'Pause, carry on later' : 'No more play today'

  async function run(action: () => Promise<boolean>) {
    if (await action()) p.onClose()
  }

  const option = (label: string, note: string, to: Step) => (
    <li>
      <button type="button" className={s.row} onClick={() => setStep(to)}>
        <span className={s.rowMain}>
          <span className={s.rowName} style={{ whiteSpace: 'normal' }}>{label}</span>
          <span className={s.rowNote}>{note}</span>
        </span>
        <span aria-hidden className={s.rowSide}>›</span>
      </button>
    </li>
  )

  const field: React.CSSProperties = { width: 96, minHeight: 48, padding: '8px 12px', borderRadius: 10, border: '1px solid var(--border-strong)', background: 'var(--surface)', color: 'var(--text)', fontSize: 18, textAlign: 'center' }
  const primary: React.CSSProperties = { minHeight: 52, borderRadius: 12, border: 'none', background: 'var(--accent)', color: '#fff', font: '700 16px var(--font-body), sans-serif', cursor: 'pointer' }
  const line: React.CSSProperties = { margin: '0 0 12px', fontSize: 15, color: 'var(--text)', lineHeight: 1.45 }

  return (
    <div className={s.overlay} onClick={p.onClose}>
      <div className={s.sheet} ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby={`${uid}-t`} tabIndex={-1} onClick={e => e.stopPropagation()}>
        <div className={s.handle} />
        <div className={s.head}>
          <h2 id={`${uid}-t`} className={s.title}>{title}</h2>
          <p className={s.subtitle} data-testid="rain-context">
            {rainContext({ battingName: p.battingName, runs: p.runs, wickets: p.wickets, overs: p.oversText, target: p.target })}
          </p>
        </div>

        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
          {step === 'menu' && (
            <ul className={s.list} aria-label="What happens now?">
              {option('Shorten the innings', chase ? 'Fewer overs for the chase, with the revised target' : 'Fewer overs for this innings', 'shorten')}
              {option('Pause, carry on later', 'Nothing changes; the match stays in progress', 'pause')}
              {option('No more play today', chase ? 'A result by DLS, or abandon' : 'The match is abandoned', 'stop')}
            </ul>
          )}

          {step === 'shorten' && (
            <>
              <label style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '0 0 12px', textTransform: 'none', letterSpacing: 0, fontSize: 15, color: 'var(--text)' }}>
                <input type="number" inputMode="numeric" aria-label={chase ? 'Overs for the chase' : 'Overs for this innings'} min={startedOvers} max={p.oversPerInnings}
                  value={overs} onChange={e => setOvers(e.target.value)} style={field} />
                overs (now {p.oversNow}; at least {startedOvers})
              </label>
              {chase && (
                <>
                  {p.team1 ? (
                    <p style={line} data-testid="rain-revised-target">
                      {dls != null
                        ? <>New target <b>{manual ? Number(manual) : dls}</b>{manual ? ' (given by the umpires)' : ' by DLS'} from {oversN} overs</>
                        : 'Enter the overs to see the revised target.'}
                    </p>
                  ) : <p style={line}>Loading the first innings…</p>}
                  <label style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '0 0 8px', textTransform: 'none', letterSpacing: 0, fontSize: 15, color: 'var(--text)' }}>
                    <input type="number" inputMode="numeric" min={0} aria-label="Target given by the umpires (optional)" placeholder={dls != null ? String(dls) : ''}
                      value={manual} onChange={e => setManual(e.target.value.replace(/[^0-9]/g, ''))} style={field} />
                    Target given by the umpires (optional)
                  </label>
                  <p className={s.rowNote} style={{ margin: '0 0 12px' }}>
                    Worked out from the DLS Standard Edition. If the umpires give you a target, enter it instead.
                  </p>
                </>
              )}
              <button type="button" style={{ ...primary, width: '100%', opacity: !shortenOk || !!off || p.busy || (chase && dls == null) ? 0.45 : 1 }}
                disabled={!shortenOk || !!off || p.busy || (chase && dls == null)}
                onClick={() => void run(() => chase
                  ? p.onReviseTarget(oversN, manual ? Number(manual) : dls!, !manual)
                  : p.onShorten(oversN))}>
                {chase ? 'Save the new target' : `Shorten to ${shortenOk ? oversN : '…'} overs`}
              </button>
            </>
          )}

          {step === 'pause' && (
            <>
              <p style={line}>Nothing changes: the match stays in progress and every ball is saved.</p>
              <p style={line}>When play starts again, open this match from the match list and carry on.</p>
              <button type="button" style={{ ...primary, width: '100%' }} onClick={p.onClose}>OK</button>
            </>
          )}

          {step === 'stop' && (
            resultPossible && stopTarget != null ? (
              <>
                <p style={line} data-testid="rain-stop-result">
                  By DLS, {p.battingName} needed {stopTarget - 1} to tie after {p.oversText} overs and have {p.runs}.
                </p>
                <p className={s.rowNote} style={{ margin: '0 0 12px' }}>The innings ends here. You review the result before it is published.</p>
                <button type="button" style={{ ...primary, width: '100%', opacity: off || p.busy ? 0.45 : 1 }} disabled={!!off || p.busy}
                  onClick={() => void run(() => p.onDlsResult(startedOvers, stopTarget))}>
                  End the innings and review the result
                </button>
              </>
            ) : (
              <>
                <p style={line} data-testid="rain-stop-result">
                  {chase
                    ? `Not enough overs for a result: the chase needs ${minOvers} overs.`
                    : 'With the first innings unfinished there is no result.'} The match is abandoned.
                </p>
                <button type="button" style={{ ...primary, width: '100%', background: 'var(--red)', opacity: off || p.busy ? 0.45 : 1 }} disabled={!!off || p.busy}
                  onClick={() => void run(() => p.onAbandon('Rain'))}>
                  Abandon match
                </button>
              </>
            )
          )}
          {off && step !== 'menu' && step !== 'pause' && <p className={s.rowNote} style={{ marginTop: 8 }}>{off}</p>}
        </div>

        <div className={s.footer}>
          {step === 'menu'
            ? <button type="button" className={s.quietBtn} onClick={p.onClose}>Close</button>
            : <button type="button" className={s.quietBtn} onClick={() => setStep('menu')}>Back</button>}
        </div>
      </div>
    </div>
  )
}
