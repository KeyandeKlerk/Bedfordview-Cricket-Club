'use client'
import { useRef } from 'react'
import s from './ui.module.css'

export type SegmentOption = { value: string; label: string; count?: number }

/**
 * A view switch (redesign §3.4), as a radio group: one Tab stop, arrow keys move and choose, like native radios.
 */
export default function Segmented({ label, options, value, onChange }: {
  label: string
  options: SegmentOption[]
  value: string
  onChange: (value: string) => void
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const current = Math.max(0, options.findIndex((o) => o.value === value))
  const move = (to: number) => {
    const i = (to + options.length) % options.length
    onChange(options[i].value)
    refs.current[i]?.focus()
  }
  return (
    <div role="radiogroup" aria-label={label} className={s.seg}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); move(current + 1) }
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); move(current - 1) }
      }}>
      {options.map((o, i) => (
        <button key={o.value} ref={(el) => { refs.current[i] = el }} type="button" role="radio"
          aria-checked={i === current} tabIndex={i === current ? 0 : -1} onClick={() => onChange(o.value)}>
          {o.label}{o.count !== undefined && <>{' '}<span className={s.count}>{o.count}</span></>}
        </button>
      ))}
    </div>
  )
}
