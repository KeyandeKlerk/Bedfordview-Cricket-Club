'use client'
import { useEffect, useSyncExternalStore } from 'react'
import { applyTheme, chooseTheme, currentTheme, savedTheme, type Theme } from '@/lib/theme'

/** Follows the choice made here or elsewhere on the page, and the device while nothing was chosen. */
function subscribe(changed: () => void): () => void {
  const seen = new MutationObserver(changed)
  seen.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
  const device = window.matchMedia?.('(prefers-color-scheme: light)')
  device?.addEventListener('change', changed)
  return () => { seen.disconnect(); device?.removeEventListener('change', changed) }
}

/** Null on the server and during the first render: only the browser knows the device's setting. */
function useTheme(): Theme | null {
  return useSyncExternalStore(subscribe, currentTheme, () => null)
}

/** Mounted once in the root layout: a page opened offline, or kept in another tab, catches up with the choice. */
export function ThemeSync() {
  useEffect(() => {
    const sync = () => { const t = savedTheme(); if (t && t !== document.documentElement.dataset.theme) applyTheme(t) }
    sync()
    document.addEventListener('visibilitychange', sync)
    return () => document.removeEventListener('visibilitychange', sync)
  }, [])
  return null
}

/** Switches between light and dark. `label` shows the words next to the icon (phone menu, scorer). */
export default function ThemeToggle({ className, style, label = false }: { className?: string; style?: React.CSSProperties; label?: boolean }) {
  const theme = useTheme()
  const next: Theme = theme === 'light' ? 'dark' : 'light'
  const text = next === 'light' ? 'Light mode' : 'Dark mode'
  return (
    <button type="button" className={className} style={style} onClick={() => chooseTheme(next)} aria-label={`Switch to ${next} mode`} title={label ? undefined : text}>
      <span aria-hidden="true" style={{ display: 'inline-flex', visibility: theme ? undefined : 'hidden' }}>{next === 'light' ? <Sun /> : <Moon />}</span>
      {label && <span style={{ marginLeft: 10 }}>{theme ? text : 'Light / dark'}</span>}
    </button>
  )
}

const ICON = { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const
const Sun = () => <svg {...ICON}><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
const Moon = () => <svg {...ICON}><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" /></svg>
