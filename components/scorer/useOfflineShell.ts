'use client'
import { useEffect } from 'react'
import { clearSnapshots } from '@/lib/offline/snapshot'

/**
 * Registers the offline app shell (public/sw.js) from the scorer page, in production builds only (next dev's
 * chunks change under HMR). Once the worker is active it is asked to store this page and the build assets the page
 * has loaded, so even the first visit can be reopened without a connection.
 */
export function useOfflineShell(): void {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return
    let cancelled = false
    void (async () => {
      try {
        await navigator.serviceWorker.register('/sw.js', { scope: '/' })
        const reg = await navigator.serviceWorker.ready
        if (cancelled || !reg.active) return
        const assets = new Set<string>()
        for (const e of performance.getEntriesByType('resource')) {
          if (e.name.includes('/_next/static/')) assets.add(e.name)
        }
        document.querySelectorAll<HTMLScriptElement>('script[src]').forEach((s) => assets.add(s.src))
        document.querySelectorAll<HTMLLinkElement>('link[href]').forEach((l) => {
          if (l.href.includes('/_next/static/')) assets.add(l.href)
        })
        reg.active.postMessage({ type: 'cache-page', url: location.href, assets: [...assets] })
      } catch { /* no offline shell: the page still works online */ }
    })()
    return () => { cancelled = true }
  }, [])
}

/** Sign-out: drop the cached scorer pages and the local snapshots (both hold the signed-in user's data). */
export async function clearOfflineScorerData(): Promise<void> {
  try {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration()
      reg?.active?.postMessage({ type: 'clear' })
    }
  } catch { /* no worker */ }
  await clearSnapshots().catch(() => undefined)
}
