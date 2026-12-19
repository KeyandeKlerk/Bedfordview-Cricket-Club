'use client'
import type { BallEvent } from '@/lib/cricket/types'
import { totalBallRuns, isLegalDelivery } from '@/lib/cricket/engine'

interface Props {
  balls: BallEvent[]
  onBallTap?: (ball: BallEvent) => void
  compact?: boolean
  /** 1-based over these balls belong to; used in the accessible names of tappable dots. */
  overNumber?: number
}

const RUN_WORDS = ['dot ball', 'one run', 'two runs', 'three runs', 'four', 'five runs', 'six']

/** Plain-language description of a ball, for accessible names. */
export function describeBall(ball: BallEvent): string {
  if (ball.dismissal_type) return `wicket, ${ball.dismissal_type.replace(/_/g, ' ')}`
  const extra = ball.extras_type
  if (extra === 'wide') return ball.extras_runs > 1 ? `wide plus ${ball.extras_runs - 1}` : 'wide'
  if (extra === 'no_ball') return ball.runs_off_bat > 0 ? `no ball, ${ball.runs_off_bat} off the bat` : 'no ball'
  if (extra === 'bye' || extra === 'leg_bye') {
    const kind = extra === 'bye' ? 'bye' : 'leg bye'
    return `${ball.extras_runs} ${kind}${ball.extras_runs === 1 ? '' : 's'}`
  }
  if (ball.is_boundary_four) return 'four'
  if (ball.is_boundary_six) return 'six'
  const runs = totalBallRuns(ball)
  return RUN_WORDS[runs] ?? `${runs} runs`
}

/** The over as short symbols for a line of text ("4 · 1 Wd W"). */
export function overText(balls: BallEvent[]): string {
  return balls.map(b => ballSymbol(b).symbol).join(' ')
}

function ballSymbol(ball: BallEvent): { symbol: string; color?: string } {
  if (ball.dismissal_type)                return { symbol: 'W', color: 'var(--red)' }
  if (ball.extras_type === 'wide')        return { symbol: 'Wd', color: 'var(--muted)' }
  if (ball.extras_type === 'no_ball')     return { symbol: 'NB', color: 'var(--warn)' }
  if (ball.extras_type === 'bye')         return { symbol: 'B', color: 'var(--muted)' }
  if (ball.extras_type === 'leg_bye')     return { symbol: 'LB', color: 'var(--muted)' }
  const runs = totalBallRuns(ball)
  if (runs === 0)                         return { symbol: '·' }
  if (ball.is_boundary_four)             return { symbol: '4', color: 'var(--accent)' }
  if (ball.is_boundary_six)              return { symbol: '6', color: 'var(--warn)' }
  return { symbol: String(runs) }
}

export default function OverDots({ balls, onBallTap, compact, overNumber }: Props) {
  if (balls.length === 0) {
    return (
      <div style={{ display: 'flex', gap: 6, alignItems: 'center', minHeight: compact ? 22 : 36 }}>
        <span style={{ color: 'var(--dim)', fontSize: compact ? 11 : 13 }}>Start of over</span>
      </div>
    )
  }

  return (
    <>
      <style>{`
        .ball-dot { transition: filter 0.1s; }
        .ball-dot.tappable:hover { filter: brightness(1.25); }
        .ball-dot.tappable:active { filter: brightness(0.85); }
      `}</style>
      <div style={{ display: 'flex', gap: compact ? 3 : 6, alignItems: 'center', flexWrap: 'wrap' }}>
        {balls.map((ball, i) => {
          const { symbol, color } = ballSymbol(ball)
          const legal = isLegalDelivery(ball)
          const tappable = !!onBallTap
          const wrapperStyle = {
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            minWidth: compact ? 30 : 44,
            minHeight: compact ? 30 : 44,
            padding: compact ? '0 2px' : '0 4px',
            cursor: tappable ? 'pointer' : 'default',
            pointerEvents: tappable ? 'auto' : 'none',
          } as const
          const inner = (
              <span style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: legal ? (compact ? 22 : 34) : (compact ? 26 : 38),
                height: compact ? 22 : 34,
                borderRadius: compact ? 4 : 6,
                background: 'var(--surface)',
                border: `1px solid ${color ?? 'var(--border)'}`,
                fontFamily: 'var(--font-display)',
                fontSize: compact ? 10 : 13,
                fontWeight: 800,
                color: color ?? 'var(--text)',
              }}>
                {symbol}
              </span>
          )
          /* Outer wrapper provides the touch target; inner span keeps the visual size */
          if (!tappable) {
            return <span key={ball.id ?? i} className="ball-dot" style={wrapperStyle}>{inner}</span>
          }
          return (
            <button
              key={ball.id ?? i}
              type="button"
              className="ball-dot tappable"
              title="Tap to correct this ball"
              onClick={() => onBallTap!(ball)}
              aria-label={`${overNumber != null ? `Over ${overNumber} ` : ''}ball ${i + 1}: ${describeBall(ball)}, correct this ball`}
              style={{ ...wrapperStyle, background: 'none', border: 'none', font: 'inherit', color: 'inherit' }}
            >
              {inner}
            </button>
          )
        })}
      </div>
    </>
  )
}
