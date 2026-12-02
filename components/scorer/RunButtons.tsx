'use client'
import { useRef } from 'react'

interface Props {
  onRun: (runs: number, isBoundaryFour: boolean, isBoundarySix: boolean) => void
  disabled?: boolean
  fill?: boolean
}

function RunBtn({ r, disabled, onClick, fill }: { r: number; disabled?: boolean; onClick: () => void; fill?: boolean }) {
  const isFour = r === 4
  const isSix  = r === 6
  const isFive = r === 5

  return (
    <button
      disabled={disabled}
      onClick={onClick}
      style={{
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
        color: isFive
          ? 'var(--muted)'
          : isFour
          ? 'var(--lime)'
          : isSix
          ? 'var(--gold)'
          : 'var(--text)',
        fontFamily: 'var(--font-display)',
        fontSize: isFive ? 20 : r === 0 ? 28 : 34,
        fontWeight: 900,
        cursor: disabled ? 'not-allowed' : 'pointer',
        opacity: disabled ? 0.5 : isFive ? 0.55 : 1,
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

export default function RunButtons({ onRun, disabled, fill }: Props) {
  const lastClickTime = useRef(0)
  const DEBOUNCE_MS = 400

  function handleClick(runs: number) {
    // eslint-disable-next-line react-hooks/purity -- runs in a click handler, never during render
    const now = Date.now()
    if (now - lastClickTime.current < DEBOUNCE_MS) return
    lastClickTime.current = now
    onRun(runs, runs === 4, runs === 6)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, ...(fill ? { flex: 1, minHeight: 0 } : {}) }}>
      {/* Top row: 0–3 (most common, equal width) */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, ...(fill ? { flex: 1, minHeight: 48 } : {}) }}>
        {[0, 1, 2, 3].map(r => (
          <RunBtn key={r} r={r} disabled={disabled} onClick={() => handleClick(r)} fill={fill} />
        ))}
      </div>
      {/* Bottom row: 4 and 6 take 2/5 each, 5 takes 1/5 (visually de-prioritised) */}
      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 2fr', gap: 8, ...(fill ? { flex: 1, minHeight: 48 } : {}) }}>
        {[4, 5, 6].map(r => (
          <RunBtn key={r} r={r} disabled={disabled} onClick={() => handleClick(r)} fill={fill} />
        ))}
      </div>
    </div>
  )
}
