'use client'
import { useCallback, useId, useRef, useState } from 'react'
import { useDialogA11y } from './useDialogA11y'

type Ask = { message: string; confirmLabel?: string; danger?: boolean }

function ConfirmPanel({ ask, onAnswer }: { ask: Ask; onAnswer: (ok: boolean) => void }) {
  const ref = useDialogA11y<HTMLDivElement>(() => onAnswer(false))
  const id = useId()
  return (
    <div className="ui-dialog-overlay" onClick={() => onAnswer(false)}>
      <div ref={ref} className="ui-dialog" role="alertdialog" aria-modal="true" aria-labelledby={`${id}-msg`} tabIndex={-1}
        onClick={(e) => e.stopPropagation()}>
        <p id={`${id}-msg`} className="ui-dialog-msg">{ask.message}</p>
        <div className="ui-dialog-actions">
          <button type="button" className="btn btn-ghost" onClick={() => onAnswer(false)}>Cancel</button>
          <button type="button" className={ask.danger ? 'btn btn-danger' : 'btn btn-primary'} onClick={() => onAnswer(true)}>
            {ask.confirmLabel ?? 'OK'}
          </button>
        </div>
      </div>
    </div>
  )
}

/**
 * Accessible replacement for `window.confirm`: `const [confirmDialog, confirm] = useConfirm()`, render
 * `{confirmDialog}`, then `if (!(await confirm({ message, confirmLabel: 'Delete', danger: true }))) return`.
 */
export function useConfirm(): [React.ReactNode, (ask: Ask) => Promise<boolean>] {
  const [ask, setAsk] = useState<Ask | null>(null)
  const resolver = useRef<((ok: boolean) => void) | null>(null)

  const confirm = useCallback((a: Ask) => new Promise<boolean>((resolve) => {
    resolver.current?.(false)
    resolver.current = resolve
    setAsk(a)
  }), [])

  const answer = useCallback((ok: boolean) => {
    resolver.current?.(ok)
    resolver.current = null
    setAsk(null)
  }, [])

  return [ask ? <ConfirmPanel ask={ask} onAnswer={answer} /> : null, confirm]
}
