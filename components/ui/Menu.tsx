'use client'
import Link from 'next/link'
import { useEffect, useId, useRef, useState } from 'react'
import Icon from './Icon'
import s from './ui.module.css'

export type MenuAction =
  | { label: string; onSelect: () => void; tone?: 'danger'; disabled?: boolean }
  /** `download`: a file (e.g. .ics); `external`: another site, in a new tab. Both are plain links, not app navigation. */
  | { label: string; href: string; tone?: 'danger'; download?: boolean; external?: boolean }

/**
 * A "⋯" actions menu (redesign §3.5). A disclosure, not an ARIA menu: Tab moves through the actions; Escape or a
 * click elsewhere closes it and focus returns to the button. Opening it moves focus to the first action.
 */
export default function Menu({ label, actions }: { label: string; actions: MenuAction[] }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const wrap = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    panel.current?.querySelector<HTMLElement>('a, button:not([disabled])')?.focus()
    const onDown = (e: PointerEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      button.current?.focus()
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('pointerdown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])

  if (actions.length === 0) return null
  const close = () => setOpen(false)
  return (
    <div className={s.menuWrap} ref={wrap}>
      <button ref={button} type="button" className={s.menuButton} aria-label={label} aria-expanded={open} aria-controls={id}
        onClick={() => setOpen((o) => !o)}>
        <Icon name="more" />
      </button>
      {open && (
        <div id={id} ref={panel} className={s.menuPanel}>
          {actions.map((a) => {
            const cls = [s.menuItem, a.tone === 'danger' ? s.menuDanger : ''].filter(Boolean).join(' ')
            if ('href' in a && (a.download || a.external)) {
              return <a key={a.label} href={a.href} className={cls} onClick={close} download={a.download || undefined}
                {...(a.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{a.label}</a>
            }
            return 'href' in a
              ? <Link key={a.label} href={a.href} className={cls} onClick={close}>{a.label}</Link>
              : <button key={a.label} type="button" className={cls} disabled={a.disabled} onClick={() => { close(); button.current?.focus(); a.onSelect() }}>{a.label}</button>
          })}
        </div>
      )}
    </div>
  )
}
