'use client'
import { useEffect, useRef, useState } from 'react'

interface Props {
  onRun: (runs: number, isBoundaryFour: boolean, isBoundarySix: boolean) => void
  disabled?: boolean
  fill?: boolean
  /** Right column, row 1 (after 0 · 1 · 2). */
  undo?: React.ReactNode
  /** Right column, row 2 (after 3 · 4 · 6). */
  wicket?: React.ReactNode
}

/** The word under each run key; the key's accessible name is "<digit> <word>". */
export const RUN_WORDS: Record<number, string> = { 0: 'Dot', 1: 'Single', 2: 'Two', 3: 'Three', 4: 'Four', 6: 'Six' }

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
      aria-label={`${r} ${RUN_WORDS[r]}`}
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
          ? 'rgb(var(--c-blue-mid) / 0.18)'
          : isSix
          ? 'rgb(var(--c-yellow-2) / 0.15)'
          : 'var(--surface)',
        color: isFour
          ? 'var(--lime)'
          : isSix
          ? 'var(--gold)'
          : 'var(--text)',
        fontFamily: 'var(--font-display)',
        fontSize: 'clamp(22px, 4.2dvh, 34px)' as any,
        fontWeight: 900,
        cursor: disabled ? 'not-allowed' : 'pointer',
        opacity: disabled ? 0.5 : ack === 'cooling' ? 0.45 : 1,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        lineHeight: 1,
        gap: 2,
        minHeight: 44,
        transition: 'opacity 0.1s',
        touchAction: 'manipulation',
        WebkitTapHighlightColor: 'transparent',
      }}
    >
      <span aria-hidden>{r}</span>
      <span aria-hidden style={{ fontFamily: 'var(--font-body)', fontSize: 'clamp(10px, 1.5dvh, 12px)' as any, fontWeight: 600, opacity: 0.75 }}>
        {RUN_WORDS[r]}
      </span>
    </button>
  )
}

export default function RunButtons({ onRun, disabled, fill, undo, wicket }: Props) {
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

  // position: relative so Undo's confirm can cover its own row.
  const row: React.CSSProperties = { position: 'relative', display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, ...(fill ? { flex: 1, minHeight: 44 } : {}) }
  const slot = (node: React.ReactNode) => <div style={{ display: 'flex', minWidth: 0 }}>{node}</div>
  const key = (r: number) => <RunBtn key={r} r={r} disabled={disabled} onClick={() => handleClick(r)} fill={fill} ack={ackFor(r)} />

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, ...(fill ? { flex: 1, minHeight: 0 } : {}) }}>
      {/* 0 · 1 · 2 · Undo / 3 · 4 · 6 · Wicket. 5+ lives in the extras row. */}
      <div role="group" aria-label="Runs" style={row}>
        {[0, 1, 2].map(key)}
        {undo ? slot(undo) : <div />}
      </div>
      <div role="group" aria-label="More runs and wicket" style={row}>
        {[3, 4, 6].map(key)}
        {wicket ? slot(wicket) : <div />}
      </div>
    </div>
  )
}
