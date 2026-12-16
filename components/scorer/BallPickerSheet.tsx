'use client'
import { useDialogA11y } from '@/components/ui/useDialogA11y'
import type { BallEvent } from '@/lib/cricket/types'
import { isLegalDelivery } from '@/lib/cricket/engine'
import OverDots from './OverDots'

interface Props {
  balls: BallEvent[]
  playerName: (id: string) => string
  onPick: (ball: BallEvent) => void
  onClose: () => void
}

/** Groups balls into overs by legal deliveries (stored over numbers of queued balls are placeholders). */
export function groupByOver(balls: BallEvent[]): { over: number; balls: BallEvent[] }[] {
  const overs: { over: number; balls: BallEvent[] }[] = []
  let legal = 0
  for (const b of balls) {
    // A ball belongs to the over its legal-ball count so far falls in (wides/no-balls stay in the current over).
    const over = Math.floor(legal / 6)
    if (isLegalDelivery(b)) legal++
    const last = overs[overs.length - 1]
    if (last && last.over === over) last.balls.push(b)
    else overs.push({ over, balls: [b] })
  }
  return overs
}

/** Pick any ball of the innings to correct, newest over first (P2-19). */
export default function BallPickerSheet({ balls, playerName, onPick, onClose }: Props) {
  const dialogRef = useDialogA11y<HTMLDivElement>(onClose)
  const overs = groupByOver(balls).reverse()
  return (
    <div
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', zIndex: 190, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
      onClick={onClose}>
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-label="Choose a ball to correct" tabIndex={-1} onClick={e => e.stopPropagation()}
        style={{ width: '100%', maxWidth: 520, maxHeight: '80dvh', overflowY: 'auto', background: 'rgb(var(--c-surface))', border: '1px solid rgb(var(--c-blue-mid) / 0.25)', borderRadius: '14px 14px 0 0', padding: '20px 16px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div style={{ fontFamily: 'var(--font-display)', fontWeight: 800, fontSize: 18, color: 'var(--text)' }}>Correct a ball</div>
          <button onClick={onClose} aria-label="Close" style={{ minWidth: 44, minHeight: 44, background: 'none', border: 'none', color: 'var(--muted)', fontSize: 20, cursor: 'pointer' }}>×</button>
        </div>
        {overs.length === 0 && <p style={{ color: 'var(--muted)', fontSize: 13 }}>No balls yet this innings.</p>}
        {overs.map(o => (
          <div key={o.over} data-over={o.over + 1} style={{ padding: '8px 0', borderTop: '1px solid var(--border)' }}>
            <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 4 }}>
              Over {o.over + 1} · {playerName(o.balls[0].bowler_id)}
            </div>
            <OverDots balls={o.balls} onBallTap={onPick} overNumber={o.over + 1} />
          </div>
        ))}
      </div>
    </div>
  )
}
