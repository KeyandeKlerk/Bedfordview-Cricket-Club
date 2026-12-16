import { competitionLabel } from '@/lib/cricket/match-label'
import 'server-only'
import type { Metadata } from 'next'
import { createAnonServerDb } from '@/lib/supabase/server'
import { getMatch } from '@/lib/db/cricket'
import { getClubSettings } from '@/lib/db/club'
import { formatWhen } from './text'

/**
 * Title / description / Open Graph for a match link (fixture, live score or result), from public data only.
 * The preview image comes from the route's `opengraph-image`. Returns {} for an unknown match.
 */
export async function matchMetadata(matchId: string, path: 'matches' | 'results'): Promise<Metadata> {
  try {
    const db = createAnonServerDb()
    const [m, settings] = await Promise.all([getMatch(db, matchId), getClubSettings(db)])
    const title = `${settings.short_name} vs ${m.opponent?.canonical_name ?? 'TBC'}`
    const when = formatWhen(m.match_date, settings.timezone)
    const place = m.ground?.name ? ` at ${m.ground.name}` : ''
    const description = m.status === 'completed' && m.result_text
      ? `${m.result_text}. ${when.date}${place}.`
      : m.status === 'upcoming'
        ? `${when.date}, ${when.time}${place}. ${competitionLabel(m)}.`
        : `${when.date}${place}. Follow the scorecard on ${settings.name}.`
    return {
      title,
      description,
      openGraph: { title, description, siteName: settings.name, type: 'website', url: `/${path}/${matchId}` },
      twitter: { card: 'summary_large_image', title, description },
    }
  } catch {
    return {}
  }
}
