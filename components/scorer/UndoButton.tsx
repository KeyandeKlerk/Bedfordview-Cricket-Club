'use client'
import { useEffect, useState } from 'react'
import type { BallEvent } from '@/lib/cricket/types'
import { undoPhrase } from './armedExtra'

interface Props {
  lastBall: BallEvent | null
  playerName?: (id: string) => string
  onUndo: (ballId: string) => void
  disabled?: boolean
  /** Undo goes through undo_last_ball (online only): why it is unavailable right now, shown when tapped. */
  disabledReason?: string | null
  /** `bar`: the top bar (redesign §6.6); `full`: the full-width button under a pending choice (next batter, bowler). */
  variant?: 'bar' | 'full'
}

/**
 * Undo, labelled with what it takes back ("Undo 4 runs", "Undo wide", "Undo wicket"). No confirm (redesign §6.6):
 * the scorer shows an "Undid …" toast instead. Before the first ball it is a disabled "Undo".
 */
export default function UndoButton({ lastBall, onUndo, disabled, disabledReason, variant = 'full' }: Props) {
  const [reasonShown, setReasonShown] = useState(false)
  useEffect(() => {
    if (!reasonShown) return
    const t = setTimeout(() => setReasonShown(false), 3000)
    return () => clearTimeout(t)
  }, [reasonShown])

  const bar = variant === 'bar'
  if (!lastBall && !bar) return null
  const label = lastBall ? `Undo ${undoPhrase(lastBall)}` : 'Undo'
  const off = !lastBall || (disabled && !disabledReason)

  return (
    <span style={{ position: 'relative', display: bar ? 'inline-flex' : 'block', minWidth: 0 }}>
      <button
        type="button"
        className={bar ? 'scorer-undo-bar' : 'btn btn-ghost'}
        disabled={off}
        aria-disabled={disabledReason ? true : undefined}
        title={disabledReason ?? undefined}
        onClick={() => {
          if (!lastBall) return
          if (disabledReason) { setReasonShown((v) => !v); return }
          if (disabled) return
          onUndo(lastBall.id)
        }}
        style={bar ? { opacity: disabledReason ? 0.5 : undefined } : {
          color: 'var(--red)', borderColor: 'rgb(var(--c-red-brick) / 0.4)', minHeight: 44, width: '100%', justifyContent: 'center',
          opacity: disabledReason ? 0.5 : 0.85, WebkitTapHighlightColor: 'transparent',
        }}
      >
        <span aria-hidden>↶</span> <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</span>
      </button>
      {reasonShown && disabledReason && (
        <span role="status" style={bar
          ? { position: 'absolute', top: '100%', right: 0, zIndex: 5, marginTop: 4, width: 220, padding: '6px 10px', borderRadius: 8, background: 'var(--panel)', border: '1px solid var(--border)', fontSize: 12, color: 'var(--muted)' }
          : { display: 'block', fontSize: 11, color: 'var(--muted)', textAlign: 'center', marginTop: 4 }}>
          {disabledReason}
        </span>
      )}
    </span>
  )
}
