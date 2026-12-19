'use client'
import { useId } from 'react'
import { useDialogA11y } from './useDialogA11y'
import Icon from './Icon'
import s from './ui.module.css'

/**
 * A bottom sheet on a phone, a centred dialog on wider screens (redesign §3.8), with the modal behaviour of
 * useDialogA11y (focus in, Tab trapped, Escape, focus returned). Without `onClose` the step cannot be cancelled
 * (for example the next batter after a wicket): there is no Cancel, Escape and the backdrop do nothing, and
 * `lockedNote` says why.
 */
export default function Sheet({ title, subtitle, onClose, onBack, lockedNote, footer, children }: {
  title: string
  subtitle?: React.ReactNode
  onClose?: () => void
  /** A back arrow, for a multi-step sheet. */
  onBack?: () => void
  lockedNote?: string
  footer?: React.ReactNode
  children: React.ReactNode
}) {
  const ref = useDialogA11y<HTMLDivElement>(onClose)
  const titleId = useId()
  return (
    <div className={s.scrim} onClick={(e) => { if (e.target === e.currentTarget) onClose?.() }}>
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} className={s.sheet}>
        <div className={s.sheetHead}>
          {onBack && (
            <button type="button" className={s.iconButton} aria-label="Back" onClick={onBack}><Icon name="chevron-left" /></button>
          )}
          <div className={s.sheetHeadText}>
            <h2 id={titleId} className={s.sheetTitle}>{title}</h2>
            {subtitle && <div className={s.sheetSub}>{subtitle}</div>}
          </div>
          {onClose && (
            <button type="button" className={s.iconButton} aria-label="Cancel" onClick={onClose}><Icon name="x" /></button>
          )}
        </div>
        {!onClose && lockedNote && <p className={s.sheetNote}>{lockedNote}</p>}
        <div className={s.sheetBody}>{children}</div>
        {footer && <div className={s.sheetFoot}>{footer}</div>}
      </div>
    </div>
  )
}
