'use client'
import Link from 'next/link'
import { useId } from 'react'
import s from './ui.module.css'

export type ButtonVariant = 'primary' | 'secondary' | 'quiet' | 'danger'

type Common = {
  /** primary: at most one per screen. */
  variant?: ButtonVariant
  size?: 'md' | 'lg'
  loading?: boolean
  /** Why it is disabled, shown under the button and linked to it (never only a faded look). */
  disabledReason?: string | null
  className?: string
  children: React.ReactNode
}
type AsButton = Common & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'className' | 'children'> & { href?: undefined }
type AsLink = Common & { href: string; onClick?: React.MouseEventHandler<HTMLAnchorElement>; 'aria-label'?: string; 'data-testid'?: string }

/** Redesign §3.1. Renders a link when given `href`. */
export default function Button(props: AsButton | AsLink) {
  const { variant = 'secondary', size = 'md', loading = false, disabledReason, className, children } = props
  const reasonId = useId()
  const cls = [s.btn, s[variant], size === 'lg' ? s.lg : '', className ?? ''].filter(Boolean).join(' ')
  const body = <>{loading && <span className={s.spinner} aria-hidden="true" />}{children}</>

  if (props.href !== undefined) {
    return <Link href={props.href} className={cls} onClick={props.onClick} aria-label={props['aria-label']} data-testid={props['data-testid']}>{body}</Link>
  }
  const { variant: _v, size: _s, loading: _l, disabledReason: _d, className: _c, children: _ch, href: _h, disabled, type, ...rest } = props
  const off = disabled || loading
  const reason = disabled && disabledReason ? disabledReason : null
  return (
    <>
      <button {...rest} type={type ?? 'button'} className={cls} disabled={off} aria-busy={loading || undefined}
        aria-describedby={reason ? reasonId : rest['aria-describedby']}>
        {body}
      </button>
      {reason && <span id={reasonId} className={s.reason}>{reason}</span>}
    </>
  )
}
