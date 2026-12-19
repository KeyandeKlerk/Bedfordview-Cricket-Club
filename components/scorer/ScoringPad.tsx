'use client'
import { useState } from 'react'
import RunButtons from './RunButtons'
import ExtrasRow from './ExtrasRow'
import RunsPickerSheet from './RunsPickerSheet'
import { ARMED_LABEL, combineArmed, type ArmedExtra, type ExtraBall, type NoBallRuns } from './armedExtra'
import s from './pad.module.css'

interface Props {
  onRun: (runs: number, isBoundaryFour: boolean, isBoundarySix: boolean) => void
  /** An armed extra plus the runs tapped after it. */
  onExtra: (ball: ExtraBall) => void
  /** Wicket, with the armed extra if any (the wicket sheet applies it, e.g. stumped off a wide). */
  onWicket: (armed: ArmedExtra | null) => void
  onOptions: () => void
  /** Opens the scorecard; left out on a tablet sideways, where it is always open (no Scorecard key). */
  onScorecard?: () => void
  /** Swap who is on strike for the next ball (pressed while the swap is pending). */
  onSwap?: () => void
  swapped?: boolean
  swapDisabled?: boolean
  disabled: boolean
  wicketDisabled: boolean
  /** A pending choice (next batter / bowler / end innings): replaces the keys. */
  prompt?: React.ReactNode
  /** Wicket label, e.g. 'Wicket (run out only)' on a free hit. */
  wicketLabel?: string
  /** Dims and blocks the keys while a ball is saving. */
  saving?: boolean
  /** More… is blocked only by lack of write access, never while a ball saves or a choice is pending. */
  optionsDisabled?: boolean
  /** More → More runs (5, 7…) is open; combined with an armed extra like any run key. */
  moreRuns?: boolean
  onMoreRunsClose?: () => void
}

/**
 * The pad (redesign §6.2): runs, boundaries and Wicket, the extras that arm the next run tap, then
 * Swap strike · Scorecard · More…. Armed: a strip over the bottom row says "Wide · now tap the runs" with Cancel (for a
 * no-ball: off the bat / byes / leg byes), and the run keys relabel. A coming free hit is shown in the score card.
 */
export default function ScoringPad({
  onRun, onExtra, onWicket, onOptions, onScorecard, onSwap, swapped = false, swapDisabled = true, disabled, wicketDisabled,
  prompt, wicketLabel = 'Wicket', saving, optionsDisabled = false, moreRuns = false, onMoreRunsClose,
}: Props) {
  const [armed, setArmed] = useState<ArmedExtra | null>(null)
  const [nbRuns, setNbRuns] = useState<NoBallRuns>('bat')
  const arm = (t: ArmedExtra | null) => { setArmed(t); setNbRuns('bat') }
  // Disarm whenever the pad cannot take a ball (a prompt, read-only); the extra never carries over to a later ball.
  if (armed && (disabled || prompt)) arm(null)

  function run(runs: number, four: boolean, six: boolean) {
    if (!armed) { onRun(runs, four, six); return }
    const ball = combineArmed(armed, runs, nbRuns)
    if (!ball) return
    arm(null)
    onExtra(ball)
  }

  return (
    <div className="scorer-pad" style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
      <div className={s.pad} style={prompt ? { overflowY: 'auto' } : undefined}>
        {prompt ?? (
          <div className={s.pad} style={{ opacity: saving ? 0.3 : 1, pointerEvents: saving ? 'none' : 'auto' }}>
            <RunButtons
              onRun={run}
              disabled={disabled}
              armed={armed}
              wicket={
                <button type="button" onClick={() => { const a = armed; arm(null); onWicket(a) }} disabled={wicketDisabled} className={s.wicket}>{wicketLabel}</button>
              }
            />
            <ExtrasRow armed={armed} onArm={arm} disabled={disabled} />
          </div>
        )}
      </div>
      <div style={{ position: 'relative', paddingTop: 8, flexShrink: 0 }}>
        <div role="group" aria-label="More" className={s.bottom}
          style={{ ...(onScorecard ? {} : { gridTemplateColumns: 'repeat(2, 1fr)' }), ...(armed ? { visibility: 'hidden' } : {}) }}>
          <button type="button" className={s.quiet} onClick={onSwap} disabled={swapDisabled || !onSwap} aria-pressed={swapped}>Swap strike</button>
          {onScorecard && <button type="button" className={s.quiet} onClick={onScorecard}>Scorecard</button>}
          <button type="button" className={s.quiet} onClick={onOptions} disabled={optionsDisabled}>More…</button>
        </div>
        {/* Armed: the strip stands in for the bottom row, so no key ever moves (the pad's boxes depend only on the viewport). */}
        {armed && !prompt && (
          <div className={s.strip} role="status">
            {armed === 'no_ball' ? (
              <span role="group" aria-label="No ball: the runs were" className={s.nbGroup}>
                {([['bat', 'off the bat'], ['bye', 'byes'], ['leg_bye', 'leg byes']] as const).map(([v, l]) => (
                  <button key={v} type="button" className={s.stripBtn} aria-pressed={nbRuns === v} onClick={() => setNbRuns(v)}>{l}</button>
                ))}
              </span>
            ) : <span>{ARMED_LABEL[armed]} · now tap the runs</span>}
            <button type="button" className={s.stripBtn} onClick={() => arm(null)}>Cancel</button>
          </div>
        )}
      </div>
      {moreRuns && (
        <RunsPickerSheet
          onPick={(runs) => { onMoreRunsClose?.(); run(runs, false, false) }}
          onClose={() => onMoreRunsClose?.()}
        />
      )}
    </div>
  )
}
