'use client'
import { useDialogA11y } from './useDialogA11y'

/** A modal panel with focus trap, Escape and focus return (see useDialogA11y), for dialogs rendered inline. */
export default function DialogFrame({ label, onClose, className, style, children }: {
  label: string
  onClose?: () => void
  className?: string
  style?: React.CSSProperties
  children: React.ReactNode
}) {
  const ref = useDialogA11y<HTMLDivElement>(onClose)
  return (
    <div ref={ref} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} className={className} style={style}>
      {children}
    </div>
  )
}
