import { NextResponse } from 'next/server'
import { createAnonServerDb } from '@/lib/supabase/server'
import { getClubSettings, getPublicTeam, listEnabledModules } from '@/lib/db/club'
import { getMatch, listCalendarMatches } from '@/lib/db/cricket'
import { isDbError } from '@/lib/db/errors'
import { buildCalendar } from '@/lib/calendar/ics'
import { matchToEvent } from '@/lib/calendar/events'
import { moduleOn } from '@/lib/modules'
import { siteOrigin } from '@/lib/site-url'

export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const RECENT_DAYS = 60
const CACHE = 'public, max-age=300, s-maxage=600, stale-while-revalidate=3600'

function bad(message: string) {
  return NextResponse.json({ error: message }, { status: 400, headers: { 'Cache-Control': 'no-store' } })
}

/**
 * Public iCalendar feed (P4-6): fixtures from the last 60 days onwards, all statuses (cancelled ones are published
 * as STATUS:CANCELLED so subscribers see them go). `?category=senior|junior` and/or `?competition=<id>` filter;
 * `?team=<id>` follows one team. `?match=<id>` returns that one match as a download. Anonymous data only; no cookies are read.
 */
export async function GET(req: Request) {
  const url = new URL(req.url)
  const category = url.searchParams.get('category')
  const competition = url.searchParams.get('competition')
  const teamId = url.searchParams.get('team')
  const matchId = url.searchParams.get('match')
  if (category && category !== 'senior' && category !== 'junior') return bad('category must be senior or junior')
  if (competition && !UUID.test(competition)) return bad('invalid competition')
  if (teamId && !UUID.test(teamId)) return bad('invalid team')
  if (matchId && !UUID.test(matchId)) return bad('invalid match')

  try {
    const db = createAnonServerDb()
    const [settings, enabled] = await Promise.all([getClubSettings(db), listEnabledModules(db).catch(() => null)])
    if (!moduleOn(enabled, 'matches')) return NextResponse.json({ error: 'No fixtures at this club' }, { status: 404, headers: { 'Cache-Control': 'no-store' } })
    const origin = siteOrigin(url.origin)
    const ctx = { clubShortName: settings.short_name, siteOrigin: origin }
    const host = new URL(origin).hostname

    let events
    let name = `${settings.name} fixtures`
    if (matchId) {
      events = [matchToEvent(await getMatch(db, matchId), ctx)]
    } else {
      const team = teamId ? await getPublicTeam(db, teamId) : null
      if (teamId && !team) return NextResponse.json({ error: 'Team not found' }, { status: 404, headers: { 'Cache-Control': 'no-store' } })
      const from = new Date(Date.now() - RECENT_DAYS * 86_400_000).toISOString()
      const rows = await listCalendarMatches(db, {
        from, category: category ?? undefined, competitionId: competition ?? undefined, teamId: teamId ?? undefined,
      })
      events = rows.map((m) => matchToEvent(m, ctx))
      if (team) name += ` (${team.name})`
      else if (category) name += ` (${category === 'junior' ? 'junior' : 'senior'})`
      else if (competition && rows[0]?.competition?.name) name += ` (${rows[0].competition.name})`
    }

    const body = buildCalendar({ prodId: `-//${host}//Club-fixtures//EN`, name, timezone: settings.timezone, events })
    return new NextResponse(body, {
      headers: {
        'Content-Type': 'text/calendar; charset=utf-8',
        'Cache-Control': matchId ? 'public, max-age=300, s-maxage=300' : CACHE,
        'Content-Disposition': `${matchId ? 'attachment' : 'inline'}; filename="${matchId ? `match-${matchId}` : 'fixtures'}.ics"`,
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch (e) {
    if (isDbError(e, 'NOT_FOUND')) return NextResponse.json({ error: 'Match not found' }, { status: 404, headers: { 'Cache-Control': 'no-store' } })
    console.error('calendar feed failed', e instanceof Error ? e.message : e)
    return NextResponse.json({ error: 'Calendar unavailable' }, { status: 503, headers: { 'Cache-Control': 'no-store' } })
  }
}
