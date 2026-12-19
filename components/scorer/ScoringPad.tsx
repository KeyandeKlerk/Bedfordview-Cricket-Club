'use client'
import { useState } from 'react'
import RunButtons from './RunButtons'
import ExtrasRow from './ExtrasRow'
import RunsPickerSheet from './RunsPickerSheet'

interface Props {
  onRun: React.ComponentProps<typeof RunButtons>['onRun']
  onWicket: () => void
  onExtra: React.ComponentProps<typeof ExtrasRow>['onExtra']
  onOptions: () => void
  onScorecard: () => void
  /** Opens the ball picker to correct a recorded ball. */
  onEditBall: () => void
  /** No balls yet, or no write access. */
  editDisabled?: boolean
  /** The compact Undo control, top of the right column. */
  undo?: React.ReactNode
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
  minHeight: 44, borderRadius: 9, background: 'rgb(var(--c-veil) / 0.04)',
  border: '1px solid rgb(var(--c-veil) / 0.15)', color: 'var(--muted)', fontSize: 13, fontWeight: 600,
  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, touchAction: 'manipulation',
}

export default function ScoringPad({ onRun, onWicket, onExtra, onOptions, onScorecard, onEditBall, editDisabled = false, undo, disabled, wicketDisabled, prompt, wicketLabel = 'WICKET', saving, optionsDisabled = false }: Props) {
  const [morePicker, setMorePicker] = useState(false)
  const cur = (off: boolean) => (off ? 'not-allowed' : 'pointer')
  return (
    <div className="scorer-pad" style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflowY: prompt ? 'auto' : 'hidden' }}>
        {prompt ?? (
          <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', opacity: saving ? 0.3 : 1, pointerEvents: saving ? 'none' : 'auto' }}>
            <ExtrasRow onExtra={onExtra} disabled={disabled} onMore={() => setMorePicker(true)} />
            <RunButtons
              onRun={onRun}
              disabled={disabled}
              fill
              undo={undo}
              wicket={
                <button onClick={onWicket} disabled={wicketDisabled} className="scorer-wicket-btn" style={{ marginBottom: 0, height: '100%', width: '100%', minWidth: 0 }}>
                  {wicketLabel}
                </button>
              }
            />
          </div>
        )}
      </div>
      <div role="group" aria-label="More" style={{ flexShrink: 0, display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, paddingTop: 8 }}>
        <button onClick={onScorecard} style={{ ...bottomBtn, cursor: 'pointer' }}>Scorecard</button>
        <button disabled={editDisabled} onClick={onEditBall} style={{ ...bottomBtn, opacity: editDisabled ? 0.45 : 1, cursor: cur(editDisabled) }}>Edit ball</button>
        <button disabled={optionsDisabled} onClick={onOptions} style={{ ...bottomBtn, opacity: optionsDisabled ? 0.45 : 1, cursor: cur(optionsDisabled) }}>
          <span style={{ fontSize: 16, lineHeight: 1 }}>⚙</span>
          <span style={{ whiteSpace: 'nowrap' }}>Match options</span>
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
