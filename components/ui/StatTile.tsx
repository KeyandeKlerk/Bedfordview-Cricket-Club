'use client'
import { useId, useState } from 'react'
import Icon from './Icon'
import s from './ui.module.css'

/** A small "i" that explains a term on hover, focus or tap (the explanation is also its description). */
export function InfoTooltip({ text, label = 'What does this mean?' }: { text: string; label?: string }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  return (
    <span className={s.tipWrap} onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button type="button" className={s.tip} aria-label={label} aria-describedby={id} aria-expanded={open}
        onClick={() => setOpen((o) => !o)} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)}
        onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false) }}>
        <Icon name="info" size={16} />
      </button>
      <span id={id} role="tooltip" className={open ? s.tipText : s.srOnly}>{text}</span>
    </span>
  )
}

/**
 * A big number and a label in plain words ("runs per dismissal", not "Avg"); `term` gives the cricket word in a
 * tooltip (redesign §3.6).
 */
export default function StatTile({ value, label, term }: { value: React.ReactNode; label: string; term?: string }) {
  return (
    <div className={s.stat}>
      <div className={s.statValue}>{value}</div>
      <div className={s.statLabel}>{label}{term && <InfoTooltip text={term} label={`About ${label}`} />}</div>
    </div>
  )
}
