'use client'
import { useId } from 'react'
import s from './ui.module.css'

type FieldProps = { label: string; error?: string | null; hint?: string | null }

/** A visible label (never placeholder-only), the control, then a hint or an error line tied to it (§3.10). */
function Wrap({ label, error, hint, id, children }: FieldProps & { id: string; children: React.ReactNode }) {
  return (
    <div className={s.field}>
      <label className={s.label} htmlFor={id}>{label}</label>
      {children}
      {error ? <span id={`${id}-msg`} className={s.error}>{error}</span>
        : hint ? <span id={`${id}-msg`} className={s.hint}>{hint}</span> : null}
    </div>
  )
}

export function Input({ label, error, hint, id: given, className, ...rest }: FieldProps & React.InputHTMLAttributes<HTMLInputElement>) {
  const auto = useId()
  const id = given ?? auto
  return (
    <Wrap label={label} error={error} hint={hint} id={id}>
      <input {...rest} id={id} className={[s.input, className ?? ''].filter(Boolean).join(' ')}
        aria-invalid={error ? true : undefined} aria-describedby={error || hint ? `${id}-msg` : undefined} />
    </Wrap>
  )
}

export type SelectOption = { value: string; label: string }

export function Select({ label, error, hint, id: given, options, className, ...rest }: FieldProps & { options: SelectOption[] } & React.SelectHTMLAttributes<HTMLSelectElement>) {
  const auto = useId()
  const id = given ?? auto
  return (
    <Wrap label={label} error={error} hint={hint} id={id}>
      <select {...rest} id={id} className={[s.select, className ?? ''].filter(Boolean).join(' ')}
        aria-invalid={error ? true : undefined} aria-describedby={error || hint ? `${id}-msg` : undefined}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </Wrap>
  )
}

export function Checkbox({ label, ...rest }: { label: React.ReactNode } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  return (
    <label className={s.check}>
      <input type="checkbox" {...rest} />
      {label}
    </label>
  )
}
