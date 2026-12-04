'use client'
import { useState } from 'react'
import RunButtons from './RunButtons'
import ExtrasRow from './ExtrasRow'
import RunsPickerSheet from './RunsPickerSheet'

interface Props {
  onRun: React.ComponentProps<typeof RunButtons>['onRun']
  onWicket: () => void
  onExtra: React.ComponentProps<typeof ExtrasRow>['onExtra']
  onPenalty: () => void
  onOptions: () => void
  disabled: boolean
  wicketDisabled: boolean
  /** A pending choice (next batter / bowler / end innings): replaces the run grid and extras. */
  prompt?: React.ReactNode
  /** Wicket label, e.g. 'WICKET (RO only)' on a free hit. */
  wicketLabel?: string
  /** Dims and blocks the run grid and extras while a ball is saving. */
  saving?: boolean
  /** ⚙ Match options is blocked only by lack of write access, never while a ball saves or a choice is pending. */
  optionsDisabled?: boolean
}

const bottomBtn: React.CSSProperties = {
  minHeight: 44, borderRadius: 9, background: 'rgba(255,255,255,0.04)',
  border: '1px solid rgba(255,255,255,0.15)', color: 'var(--muted)', fontSize: 13, fontWeight: 600,
  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, touchAction: 'manipulation',
}

export default function ScoringPad({ onRun, onWicket, onExtra, onPenalty, onOptions, disabled, wicketDisabled, prompt, wicketLabel = 'WICKET', saving, optionsDisabled = false }: Props) {
  const [morePicker, setMorePicker] = useState(false)
  const ballOff = disabled || !!prompt // no ball can be recorded while a choice is pending
  const cur = (off: boolean) => (off ? 'not-allowed' : 'pointer')
  return (
    <div className="scorer-pad" style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflowY: prompt ? 'auto' : 'hidden' }}>
        {prompt ?? (
          <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', opacity: saving ? 0.3 : 1, pointerEvents: saving ? 'none' : 'auto' }}>
            <ExtrasRow onExtra={onExtra} disabled={disabled} />
            <RunButtons
              onRun={onRun}
              disabled={disabled}
              fill
              wicket={
                <button onClick={onWicket} disabled={wicketDisabled} className="scorer-wicket-btn" style={{ marginBottom: 0, height: '100%' }}>
                  <span style={{ fontSize: 22, fontWeight: 900 }}>W</span>
                  {wicketLabel}
                </button>
              }
            />
          </div>
        )}
      </div>
      <div style={{ flexShrink: 0, display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, paddingTop: 8 }}>
        <button disabled={ballOff} onClick={() => setMorePicker(true)} style={{ ...bottomBtn, opacity: ballOff ? 0.4 : 1, cursor: cur(ballOff) }}>5+</button>
        <button disabled={ballOff} onClick={onPenalty} style={{ ...bottomBtn, opacity: ballOff ? 0.4 : 1, cursor: cur(ballOff) }}>Penalty</button>
        <button disabled={optionsDisabled} onClick={onOptions} style={{ ...bottomBtn, opacity: optionsDisabled ? 0.45 : 1, cursor: cur(optionsDisabled) }}>
          <span style={{ fontSize: 16, lineHeight: 1 }}>⚙</span>
          Match options
        </button>
      </div>
      {morePicker && (
        <RunsPickerSheet
          onPick={runs => { setMorePicker(false); onRun(runs, false, false) }}
          onClose={() => setMorePicker(false)}
        />
      )}
    </div>
  )
}
