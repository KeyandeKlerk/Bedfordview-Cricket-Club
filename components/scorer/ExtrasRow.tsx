'use client'
import { ARMED_LABEL, type ArmedExtra } from './armedExtra'
import s from './pad.module.css'

interface Props {
  armed: ArmedExtra | null
  /** Tap arms an extra; tapping the armed one again disarms it (null). */
  onArm: (type: ArmedExtra | null) => void
  disabled?: boolean
}

const ORDER: ArmedExtra[] = ['wide', 'no_ball', 'bye', 'leg_bye']

/** Wide · No ball · Bye · Leg bye: toggles that arm the next run tap (redesign §6.3), no sheet. */
export default function ExtrasRow({ armed, onArm, disabled }: Props) {
  return (
    <div role="group" aria-label="Extras" className={s.extras}>
      {ORDER.map((t) => (
        <button key={t} type="button" className={s.extra} disabled={disabled} aria-pressed={armed === t}
          onClick={() => onArm(armed === t ? null : t)}>
          {ARMED_LABEL[t]}
        </button>
      ))}
    </div>
  )
}
