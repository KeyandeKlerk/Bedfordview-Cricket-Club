import type { Metadata, Viewport } from 'next'
import './globals.css'
import Nav from '@/components/layout/Nav'
import SessionProvider from '@/components/layout/SessionProvider'
import { createServerDb } from '@/lib/supabase/server'
import { getSession } from '@/lib/db/session'
import { getClubSettings, getEntitlements, type ClubSettingsPublic } from '@/lib/db/club'
import { clubStatusFrom } from '@/lib/club-status'
import ClubStatusBanner from '@/components/layout/ClubStatusBanner'
import { hexToRgb } from '@/lib/club-colour'

export const dynamic = 'force-dynamic'

const FALLBACK_NAME = 'Cricket Club'
const HIGHLIGHT = '#38bdf8'
const BG = '#050c1a'

async function loadSettings(): Promise<ClubSettingsPublic | null> {
  try {
    return await getClubSettings(await createServerDb())
  } catch {
    return null
  }
}

export async function generateMetadata(): Promise<Metadata> {
  const name = (await loadSettings())?.name ?? FALLBACK_NAME
  return {
    title: name,
    description: `Official home of ${name} — fixtures, results, stats and live scoring.`,
  }
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#050c1a',
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const db = await createServerDb()
  const [settings, session] = await Promise.all([
    getClubSettings(db).catch(() => null),
    getSession(db).catch(() => ({ userId: null, email: null, capabilities: [], playerId: null, dependantIds: [] })),
  ])
  const ent = session.userId ? await getEntitlements(db).catch(() => null) : null
  const clubStatus = clubStatusFrom(!!session.userId, ent)
  const primary = settings?.primary_colour ?? '#2563eb'
  const highlight = HIGHLIGHT // secondary_colour is a brand accent (default yellow), not the UI sky highlight
  const club = {
    name: settings?.name ?? FALLBACK_NAME,
    shortName: settings?.short_name ?? 'CC',
    logoUrl: settings?.logo_url ?? null,
  }
  const primaryRgb = hexToRgb(primary)
  const highlightRgb = hexToRgb(highlight)

  // Inject all colour CSS variables derived from config
  const cssVars: Record<string, string> = {
    '--blue':       primary,
    '--blue-mid':   primary,
    '--blue-dim':   `rgba(${primaryRgb},0.15)`,
    '--blue-glow':  `rgba(${primaryRgb},0.35)`,
    '--sky':        highlight,
    '--sky-dim':    `rgba(${highlightRgb},0.15)`,
    '--black':      BG,
    '--deep':       BG,
    '--bg':         BG,
  }

  // The mesh grid uses rgba() in a CSS background-image — CSS vars don't work
  // there, so we inject it dynamically with the real colour value.
  const gridStyle = `
    body::before {
      background-image:
        linear-gradient(rgba(${primaryRgb},0.035) 1px, transparent 1px),
        linear-gradient(90deg, rgba(${primaryRgb},0.035) 1px, transparent 1px);
    }`

  return (
    <html lang="en" style={cssVars as React.CSSProperties}>
      <head>
        <style dangerouslySetInnerHTML={{ __html: gridStyle }} />
        {settings?.favicon_url && <link rel="icon" href={settings.favicon_url} />}
      </head>
      <body>
        <SessionProvider session={session} club={club} clubStatus={clubStatus}>
          <Nav club={club} />
          <ClubStatusBanner />
          {children}
        </SessionProvider>
      </body>
    </html>
  )
}
