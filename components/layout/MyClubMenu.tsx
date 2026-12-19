'use client'
import Link from 'next/link'
import { useEffect, useId, useRef, useState } from 'react'

type Props = {
  /** "My club" or "My school". */
  label: string
  initials: string
  name: string
  adminHref: string | null
  onSignOut: () => void
}

/**
 * The signed-in member's own links in one button, so the public menu fits beside it on desktop (redesign B2).
 * A disclosure, not an ARIA menu: Tab moves through the links, Escape or a click elsewhere closes it and focus
 * returns to the button.
 */
export default function MyClubMenu({ label, initials, name, adminHref, onSignOut }: Props) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const wrap = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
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

  const close = () => setOpen(false)
  return (
    <div className="myclub" ref={wrap}>
      <button ref={button} type="button" className="myclub-button" aria-expanded={open} aria-controls={id}
        onClick={() => setOpen(o => !o)}>
        {initials && <span className="nav-avatar" aria-hidden="true">{initials}</span>}
        {label}
      </button>
      {open && (
        <div id={id} className="myclub-panel">
          {name && <div className="myclub-name">{name}</div>}
          <Link href="/dashboard" onClick={close}>{label}</Link>
          <Link href="/notifications" onClick={close}>Notifications</Link>
          <Link href="/dashboard/privacy" onClick={close}>Account and privacy</Link>
          {adminHref && <Link href={adminHref} onClick={close}>Admin</Link>}
          <button type="button" onClick={() => { close(); onSignOut() }}>Sign out</button>
        </div>
      )}
      <style>{`
        .myclub { position: relative; }
        .myclub-button {
          display: flex; align-items: center; gap: 8px; min-height: 44px; padding: 0 12px 0 6px;
          border: 1px solid var(--border); border-radius: 999px; background: transparent;
          color: rgb(var(--c-ink)); font: 600 14px 'Outfit', sans-serif; cursor: pointer;
        }
        .myclub-button:hover, .myclub-button[aria-expanded="true"] { background: var(--blue-dim); }
        .myclub-panel {
          position: absolute; right: 0; top: calc(100% + 8px); min-width: 220px; z-index: 210;
          display: flex; flex-direction: column; padding: 6px;
          background: var(--surface); border: 1px solid var(--border); border-radius: 12px;
          box-shadow: 0 12px 32px rgb(var(--c-scrim) / calc(0.35 * var(--scrim-k)));
        }
        .myclub-name { padding: 8px 12px 6px; font-size: 13px; color: var(--muted); }
        .myclub-panel a, .myclub-panel button {
          display: flex; align-items: center; min-height: 44px; padding: 0 12px; border-radius: 8px;
          font: 500 15px 'Outfit', sans-serif; color: rgb(var(--c-ink)); text-decoration: none;
          background: transparent; border: 0; text-align: left; cursor: pointer;
        }
        .myclub-panel a:hover, .myclub-panel button:hover { background: var(--blue-dim); }
      `}</style>
    </div>
  )
}
