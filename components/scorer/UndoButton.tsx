'use client'
import { useEffect, useRef, useState } from 'react'
import type { BallEvent } from '@/lib/cricket/types'
import { totalBallRuns, isLegalDelivery } from '@/lib/cricket/engine'
import { describeBall } from './OverDots'

interface Props {
  lastBall: BallEvent | null
  playerName: (id: string) => string
  onUndo: (ballId: string) => void
  disabled?: boolean
  /** Undo goes through undo_last_ball (online only): why it is unavailable right now, shown under the button. */
  disabledReason?: string | null
  /**
   * `key` is the pad key (top of the right column; its confirm covers the row it sits in, so 0/1/2 cannot be tapped
   * meanwhile); `compact` is the small pill; `full` is the full-width button (new-batter picker).
   */
  variant?: 'key' | 'compact' | 'full'
}

/** "the 4", "the wide", "the wicket, bowled" for the compact confirm. */
function ballPhrase(ball: BallEvent): string {
  const runs = totalBallRuns(ball)
  if (!ball.extras_type && !ball.dismissal_type && runs > 0) return `the ${runs}`
  return `the ${describeBall(ball)}`
}

export default function UndoButton({ lastBall, playerName, onUndo, disabled, disabledReason, variant = 'full' }: Props) {
  const [confirming, setConfirming] = useState(false)
  // Reset the confirm when the last ball changes (a new ball or an undo happened meanwhile).
  const [seenBallId, setSeenBallId] = useState(lastBall?.id)
  if (seenBallId !== lastBall?.id) {
    setSeenBallId(lastBall?.id)
    setConfirming(false)
  }
  // Undo is unavailable (e.g. offline): drop the confirm, so reconnecting never brings it back without a new tap.
  if (confirming && disabledReason) setConfirming(false)

  const [reasonShown, setReasonShown] = useState(false)
  const pillRef = useRef<HTMLButtonElement>(null)
  const keepRef = useRef<HTMLButtonElement>(null)
  const wasConfirming = useRef(false)

  // Focus: "Keep" when the confirm opens (safe default), back to the pill when it closes.
  useEffect(() => {
    if (variant === 'full') return
    if (confirming) keepRef.current?.focus()
    else if (wasConfirming.current) pillRef.current?.focus()
    wasConfirming.current = confirming
  }, [confirming, variant])

  // A touch has no hover: the reason shows as text for a moment after tapping the pill.
  useEffect(() => {
    if (!reasonShown) return
    const t = setTimeout(() => setReasonShown(false), 3000)
    return () => clearTimeout(t)
  }, [reasonShown])

  const isKey = variant === 'key'
  if (!lastBall) {
    return isKey
      ? <button className="scorer-undo-key" aria-label="Undo last ball" disabled><span aria-hidden>↶</span><span>Undo</span></button>
      : null
  }

  if (variant === 'compact' || isKey) {
    if (confirming && !disabledReason) {
      return (
        <div role="group" aria-label="Confirm undo" style={isKey
          ? { position: 'absolute', inset: 0, zIndex: 2, display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 6, padding: '0 6px', borderRadius: 10, background: 'var(--panel)', border: '1px solid rgb(var(--c-red-brick) / 0.4)' }
          : { display: 'flex', alignItems: 'center', gap: 6, flexShrink: 1, minWidth: 0 }}>
          <span style={{ fontSize: 'var(--sf-small)', color: 'var(--text)', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>Undo {ballPhrase(lastBall)}?</span>
          <button
            className="btn btn-outline"
            disabled={disabled}
            onClick={() => { if (disabled) return; onUndo(lastBall.id); setConfirming(false) }}
            style={{ flexShrink: 0, minHeight: 44, minWidth: 44, padding: '0 10px', fontSize: 'var(--sf-small)', color: 'var(--red)', borderColor: 'var(--red)', justifyContent: 'center' }}
          >
            Yes, undo
          </button>
          <button
            ref={keepRef}
            className="btn btn-ghost"
            onClick={() => setConfirming(false)}
            style={{ flexShrink: 0, minHeight: 44, minWidth: 44, padding: '0 10px', fontSize: 'var(--sf-small)', justifyContent: 'center' }}
          >
            Keep
          </button>
        </div>
      )
    }
    if (isKey) {
      return (
        <>
          {reasonShown && disabledReason && (
            <span role="status" style={{ position: 'absolute', inset: 0, zIndex: 2, pointerEvents: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 8px', borderRadius: 10, background: 'var(--panel)', fontSize: 'var(--sf-small)', color: 'var(--muted)', textAlign: 'center' }}>
              {disabledReason}
            </span>
          )}
          <button
            ref={pillRef}
            className="scorer-undo-key"
            aria-label="Undo last ball"
            disabled={disabled && !disabledReason}
            aria-disabled={disabledReason ? true : undefined}
            title={disabledReason ?? undefined}
            onClick={() => {
              if (disabledReason) { setReasonShown(v => !v); return }
              setConfirming(true)
            }}
            style={{ opacity: disabledReason ? 0.5 : undefined }}
          >
            <span aria-hidden>↶</span><span>Undo</span>
          </button>
        </>
      )
    }
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
        {reasonShown && disabledReason && (
          <span role="status" style={{ fontSize: 'var(--sf-label)', color: 'var(--muted)', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {disabledReason}
          </span>
        )}
        <button
          ref={pillRef}
          className="btn btn-ghost"
          aria-label="Undo last ball"
          disabled={disabled && !disabledReason}
          aria-disabled={disabledReason ? true : undefined}
          title={disabledReason ?? undefined}
          onClick={() => {
            if (disabledReason) { setReasonShown(v => !v); return }
            setConfirming(true)
          }}
          style={{
            minHeight: 44, minWidth: 44, padding: '0 10px', flexShrink: 0, justifyContent: 'center',
            fontSize: 'var(--sf-small)', color: 'var(--red)', borderColor: 'rgb(var(--c-red-brick) / 0.4)',
            opacity: disabledReason ? 0.5 : 1,
            WebkitTapHighlightColor: 'transparent',
          }}
        >
          ↶ Undo
        </button>
      </div>
    )
  }

  function preview(): string {
    if (!lastBall) return ''
    const runs = totalBallRuns(lastBall)
    const legal = isLegalDelivery(lastBall)
    const parts: string[] = []
    if (lastBall.extras_type) parts.push(lastBall.extras_type.replace('_', '-'))
    else if (runs === 0) parts.push('dot')
    else parts.push(`${runs} run${runs !== 1 ? 's' : ''}`)
    if (lastBall.dismissal_type) parts.push(`W (${lastBall.dismissal_type.replace('_', ' ')})`)
    if (!legal) {
      if (lastBall.extras_type === 'wide') parts.push('(wide)')
      else if (lastBall.extras_type === 'no_ball') parts.push('(no ball)')
      else parts.push('(extra)')
    }
    return parts.join(', ')
  }

  if (!confirming || disabledReason) {
    return (
      <>
      <button
        className="btn btn-ghost"
        disabled={disabled || !!disabledReason}
        title={disabledReason ?? undefined}
        onClick={() => setConfirming(true)}
        style={{
          fontSize: 'clamp(11px, 1.7dvh, 14px)' as any,
          color: 'var(--red)',
          borderColor: 'rgb(var(--c-red-brick) / 0.4)',
          minHeight: 44,
          width: '100%',
          justifyContent: 'center',
          opacity: 0.75,
          WebkitTapHighlightColor: 'transparent',
        }}
      >
        Undo last ball
      </button>
      {disabledReason && (
        <div style={{ fontSize: 11, color: 'var(--muted)', textAlign: 'center', marginTop: 4 }}>{disabledReason}</div>
      )}
      </>
    )
  }

  return (
    <div style={{
      background: 'rgb(var(--c-red-brick) / 0.08)', border: '1px solid rgb(var(--c-red-brick) / 0.35)',
      borderRadius: 10, padding: '14px 16px',
    }}>
      <div style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 12, lineHeight: 1.4 }}>
        Undo: <strong style={{ color: 'var(--text)' }}>{preview()}</strong>
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <button
          className="btn btn-ghost"
          onClick={() => setConfirming(false)}
          style={{ flex: 1, justifyContent: 'center', fontSize: 14, minHeight: 46 }}
        >
          Cancel
        </button>
        <button
          className="btn btn-outline"
          onClick={() => { onUndo(lastBall.id); setConfirming(false) }}
          style={{ flex: 2, justifyContent: 'center', fontSize: 14, minHeight: 46, color: 'var(--red)', borderColor: 'var(--red)' }}
        >
          Confirm Undo
        </button>
      </div>
    </div>
  )
}
