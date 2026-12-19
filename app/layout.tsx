import type { Metadata, Viewport } from 'next'
import './globals.css'
import Nav from '@/components/layout/Nav'
import SessionProvider from '@/components/layout/SessionProvider'
import { createServerDb } from '@/lib/supabase/server'
import { getSession } from '@/lib/db/session'
import { getEntitlements } from '@/lib/db/club'
import { getClubBranding } from '@/lib/club-branding'
import { getEnabledModules } from '@/lib/modules-server'
import { clubStatusFrom } from '@/lib/club-status'
import ClubStatusBanner from '@/components/layout/ClubStatusBanner'
import DemoBanner from '@/components/layout/DemoBanner'
import { cookies } from 'next/headers'
import { ThemeSync } from '@/components/layout/ThemeToggle'
import { parseTheme, THEME_BAR, THEME_COOKIE } from '@/lib/theme'
import { accentCss, hexToRgb, readableOnLight } from '@/lib/club-colour'

// Every page renders per request: this layout reads the session (and the proxy sets a per-request CSP nonce).
// Kept explicit because getSession(...).catch() would otherwise swallow Next's dynamic-usage signal and let a
// page prerender without a session. Club branding is cached across requests instead (lib/club-branding.ts, P2-18).
export const dynamic = 'force-dynamic'

const FALLBACK_NAME = 'Cricket Club'

export async function generateMetadata(): Promise<Metadata> {
  const name = (await getClubBranding())?.name ?? FALLBACK_NAME
  const site = (process.env.NEXT_PUBLIC_SITE_URL ?? '').trim()
  let metadataBase: URL | undefined
  try { metadataBase = site ? new URL(site) : undefined } catch { /* malformed: leave unset */ }
  return {
    metadataBase,
    title: name,
    description: `Official home of ${name} — news, matches and everything happening here.`,
  }
}

export async function generateViewport(): Promise<Viewport> {
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value)
  return {
    width: 'device-width',
    initialScale: 1,
    themeColor: theme ? THEME_BAR[theme] : [
      { media: '(prefers-color-scheme: light)', color: THEME_BAR.light },
      { media: '(prefers-color-scheme: dark)', color: THEME_BAR.dark },
    ],
  }
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const db = await createServerDb()
  const [settings, session, modules] = await Promise.all([
    getClubBranding(),
    getSession(db).catch(() => ({ userId: null, email: null, capabilities: [], roles: [], playerId: null, dependantIds: [], coachedTeamIds: null })),
    getEnabledModules(),
  ])
  const ent = session.userId ? await getEntitlements(db).catch(() => null) : null
  const clubStatus = clubStatusFrom(!!session.userId, ent)
  const primary = settings?.primary_colour ?? '#2563eb'
  const club = {
    name: settings?.name ?? FALLBACK_NAME,
    shortName: settings?.short_name ?? 'CC',
    logoUrl: settings?.logo_url ?? null,
    timezone: settings?.timezone,
    clientType: settings?.client_type,
  }
  const primaryRgb = hexToRgb(primary)
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value)

  // Inject all colour CSS variables derived from config
  const cssVars: Record<string, string> = {
    '--blue':       primary,
    // --blue-mid is one of these two, by theme (globals.css).
    '--brand':      primary,
    '--brand-on-light': readableOnLight(primary),
    '--blue-dim':   `rgba(${primaryRgb},0.15)`,
    '--blue-glow':  `rgba(${primaryRgb},0.35)`,
  }

  // The mesh grid uses rgba() in a CSS background-image — CSS vars don't work
  // there, so we inject it dynamically with the real colour value (half its old strength, redesign §2.1).
  // accentCss: the club colour as the one accent in every theme (B10).
  const gridStyle = `
    body::before {
      background-image:
        linear-gradient(rgba(${primaryRgb},0.018) 1px, transparent 1px),
        linear-gradient(90deg, rgba(${primaryRgb},0.018) 1px, transparent 1px);
    }
    ${accentCss(primary)}`

  return (
    <html lang="en" data-theme={theme ?? undefined} style={cssVars as React.CSSProperties}>
      <head>
        <style dangerouslySetInnerHTML={{ __html: gridStyle }} />
        {settings?.favicon_url && <link rel="icon" href={settings.favicon_url} />}
      </head>
      <body>
        <ThemeSync />
        <SessionProvider session={session} club={club} clubStatus={clubStatus} modules={modules}>
          <Nav club={club} />
          <ClubStatusBanner />
          {process.env.DEPLOYMENT_KIND === 'demo' && <DemoBanner />}
          {children}
        </SessionProvider>
      </body>
    </html>
  )
}
