'use client'
import { useEffect, useRef, useState } from 'react'

interface Props {
  onRun: (runs: number, isBoundaryFour: boolean, isBoundarySix: boolean) => void
  disabled?: boolean
  fill?: boolean
  /** Rendered in row 2 after 4 and 6, spanning two columns. */
  wicket?: React.ReactNode
}

/** Taps within this window of the last accepted tap are ignored (double-tap guard). */
export const DEBOUNCE_MS = 400

type Ack = 'tapped' | 'cooling' | null

function RunBtn({ r, disabled, onClick, fill, ack }: { r: number; disabled?: boolean; onClick: () => void; fill?: boolean; ack: Ack }) {
  const isFour = r === 4
  const isSix  = r === 6

  return (
    <button
      disabled={disabled}
      onClick={onClick}
      data-ack={ack ?? undefined}
      style={{
        boxShadow: ack === 'tapped' ? '0 0 0 3px var(--sky)' : 'none',
        height: fill ? '100%' : 'clamp(60px, 11vw, 72px)',
        borderRadius: 10,
        border: isFour
          ? '2px solid var(--lime)'
          : isSix
          ? '2px solid var(--gold)'
          : '1px solid var(--border)',
        background: isFour
          ? 'rgba(59,130,246,0.18)'
          : isSix
          ? 'rgba(255,200,0,0.15)'
          : 'var(--surface)',
        color: isFour
          ? 'var(--lime)'
          : isSix
          ? 'var(--gold)'
          : 'var(--text)',
        fontFamily: 'var(--font-display)',
        fontSize: r === 0 ? 28 : 34,
        fontWeight: 900,
        cursor: disabled ? 'not-allowed' : 'pointer',
        opacity: disabled ? 0.5 : ack === 'cooling' ? 0.45 : 1,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        transition: 'opacity 0.1s',
        touchAction: 'manipulation',
        WebkitTapHighlightColor: 'transparent',
      }}
    >
      {r === 0 ? '0' : r}
    </button>
  )
}

export default function RunButtons({ onRun, disabled, fill, wicket }: Props) {
  const lastClickTime = useRef(0)
  // Visible debounce: the accepted button is highlighted and the rest dim until taps are accepted again,
  // so a tap swallowed by the guard is not silent.
  const [tapped, setTapped] = useState<number | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])

  function handleClick(runs: number) {
    // eslint-disable-next-line react-hooks/purity -- runs in a click handler, never during render
    const now = Date.now()
    if (now - lastClickTime.current < DEBOUNCE_MS) return
    lastClickTime.current = now
    setTapped(runs)
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => setTapped(null), DEBOUNCE_MS)
    onRun(runs, runs === 4, runs === 6)
  }
  const ackFor = (r: number): Ack => tapped === null ? null : tapped === r ? 'tapped' : 'cooling'

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, ...(fill ? { flex: 1, minHeight: 0 } : {}) }}>
      {/* Top row: 0–3 (most common, equal width) */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, ...(fill ? { flex: 1, minHeight: 44 } : {}) }}>
        {[0, 1, 2, 3].map(r => (
          <RunBtn key={r} r={r} disabled={disabled} onClick={() => handleClick(r)} fill={fill} ack={ackFor(r)} />
        ))}
      </div>
      {/* Row 2: 4 and 6 (one column each), then the wicket slot across two. 5+ lives in the pad's bottom row. */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, ...(fill ? { flex: 1, minHeight: 44 } : {}) }}>
        {[4, 6].map(r => (
          <RunBtn key={r} r={r} disabled={disabled} onClick={() => handleClick(r)} fill={fill} ack={ackFor(r)} />
        ))}
        {wicket && <div style={{ gridColumn: 'span 2', display: 'flex', minWidth: 0 }}>{wicket}</div>}
      </div>
    </div>
  )
}
