// lib/theme.ts: light or dark. The choice is a cookie, so the server renders the right one at once; until a visitor
// chooses, the device's own setting decides (app/globals.css). Colours: app/globals.css, THEMES.

export type Theme = 'light' | 'dark'
export const THEME_COOKIE = 'theme'
/** The browser bar, matching --bg. */
export const THEME_BAR: Record<Theme, string> = { dark: '#050c1a', light: '#f4f7fc' }

export function parseTheme(value: string | null | undefined): Theme | null {
  return value === 'light' || value === 'dark' ? value : null
}

/** The theme on screen now (browser only). */
export function currentTheme(): Theme {
  return parseTheme(document.documentElement.dataset.theme)
    ?? (window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark')
}

/** Shows the theme at once and remembers it on this device for a year. */
export function chooseTheme(theme: Theme): void {
  document.cookie = `${THEME_COOKIE}=${theme}; path=/; max-age=31536000; samesite=lax${location.protocol === 'https:' ? '; secure' : ''}`
  applyTheme(theme)
}

export function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', THEME_BAR[theme]))
}

/** The remembered choice (browser only). A page saved for offline use may have been rendered before it was made. */
export function savedTheme(): Theme | null {
  return parseTheme(/(?:^|;\s*)theme=([^;]*)/.exec(document.cookie)?.[1])
}
