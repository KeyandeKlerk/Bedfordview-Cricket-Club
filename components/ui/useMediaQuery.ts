'use client'
import { useSyncExternalStore } from 'react'

/** Whether a media query matches. `serverValue` is used on the server and during hydration. */
export function useMediaQuery(query: string, serverValue = false): boolean {
  return useSyncExternalStore(
    (changed) => {
      const m = window.matchMedia?.(query)
      m?.addEventListener('change', changed)
      return () => m?.removeEventListener('change', changed)
    },
    () => window.matchMedia?.(query).matches ?? serverValue,
    () => serverValue,
  )
}

/** Phones: below 640px (redesign §3.5: tables become list rows). */
export const PHONE_QUERY = '(max-width: 639px)'
