'use client'
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import Button from './Button'
import s from './ui.module.css'

type ToastAction = { label: string; onClick: () => void }
type Toast = { id: number; message: string; action?: ToastAction }
type Show = (message: string, options?: { action?: ToastAction; durationMs?: number }) => void

const ToastContext = createContext<Show | null>(null)

/**
 * Short messages such as "Saved" or "Undid 4 runs" (redesign §3.10), read out by screen readers through a
 * polite live region that is always in the page. An action (e.g. "Redo") closes the toast when used.
 */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const next = useRef(1)
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>())
  const dismiss = useCallback((id: number) => {
    setToasts((t) => t.filter((x) => x.id !== id))
    clearTimeout(timers.current.get(id))
    timers.current.delete(id)
  }, [])
  const show = useCallback<Show>((message, options) => {
    const id = next.current++
    setToasts((t) => [...t, { id, message, action: options?.action }])
    timers.current.set(id, setTimeout(() => dismiss(id), options?.durationMs ?? 5000))
  }, [dismiss])
  useEffect(() => {
    const all = timers.current
    return () => all.forEach(clearTimeout)
  }, [])
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div className={s.toasts} role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={s.toast}>
            <span>{t.message}</span>
            {t.action && (
              <Button variant="quiet" onClick={() => { dismiss(t.id); t.action!.onClick() }}>{t.action.label}</Button>
            )}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

/** Shows a toast. Outside a ToastProvider it does nothing, so a component never breaks for lack of one. */
export function useToast(): Show {
  return useContext(ToastContext) ?? (() => {})
}
