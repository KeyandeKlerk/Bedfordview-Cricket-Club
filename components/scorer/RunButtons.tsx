'use client'
import { useEffect, useRef, useState } from 'react'
import { armedKeyLabel, type ArmedExtra } from './armedExtra'
import s from './pad.module.css'

interface Props {
  onRun: (runs: number, isBoundaryFour: boolean, isBoundarySix: boolean) => void
  disabled?: boolean
  /** An armed extra relabels the keys ("+2", "ran 2"); a bye cannot be 0. */
  armed?: ArmedExtra | null
  /** Row 2, after 4 · 6: the Wicket key (spans two columns). */
  wicket?: React.ReactNode
}

/** The word under each run key; the key's accessible name is "<digit> <word>". */
export const RUN_WORDS: Record<number, string> = { 0: 'Dot', 1: 'Single', 2: 'Two', 3: 'Three', 4: 'Four', 6: 'Six' }

/** Taps within this window of the last accepted tap are ignored (double-tap guard). */
export const DEBOUNCE_MS = 400

type Ack = 'tapped' | 'cooling' | null

/** 0 · 1 · 2 · 3 / 4 · 6 · Wicket (redesign §6.2). 4 and 6 look like every other run key. */
export default function RunButtons({ onRun, disabled, armed = null, wicket }: Props) {
  const lastClickTime = useRef(0)
  // Visible debounce: the accepted key is highlighted and the rest dim until taps are accepted again,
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
  const byes = armed === 'bye' || armed === 'leg_bye'

  const key = (r: number) => {
    const label = armed ? armedKeyLabel(armed, r) : `${r} ${RUN_WORDS[r]}`
    return (
      <button key={r} type="button" className={`${s.key} ${armed ? s.armedKey : ''}`} disabled={disabled || (byes && r === 0)}
        onClick={() => handleClick(r)} data-ack={ackFor(r) ?? undefined} aria-label={label}>
        <span aria-hidden className={s.num}>{armed ? armedKeyLabel(armed, r).replace('ran ', '') : r}</span>
        <span aria-hidden className={s.word}>{armed ? (byes ? 'ran' : 'runs') : RUN_WORDS[r]}</span>
      </button>
    )
  }

  return (
    <div className={s.keys}>
      <div role="group" aria-label="Runs" className={s.row}>{[0, 1, 2, 3].map(key)}</div>
      <div role="group" aria-label="Boundaries and wicket" className={s.row}>{[4, 6].map(key)}{wicket}</div>
    </div>
  )
}
