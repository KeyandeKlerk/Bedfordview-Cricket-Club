import type { IcsEvent, IcsStatus } from './ics'
import { formatUtc } from './ics'
import { matchLabel } from '@/lib/cricket/match-label'

/** The public fields of a fixture the calendar needs (what /fixtures already shows anonymously). */
export interface CalendarMatch {
  id: string
  match_date: string
  match_format: string
  overs_per_innings: number
  status: string
  result_text: string | null
  updated_at: string
  opponent: { canonical_name: string } | null
  ground: { name: string; location: string | null } | null
  team: { name: string; category: string }
  competition: { name: string } | null
}

export interface CalendarContext {
  clubShortName: string
  /** Public origin, no trailing slash; the match link and the UID domain come from it. */
  siteOrigin: string
}

const MIN = 60_000
// Revision numbers count seconds since this instant, so they only ever grow as the row's updated_at moves forward.
const SEQUENCE_EPOCH = Date.UTC(2024, 0, 1)

/** Rough playing time: both innings at ~5 min/over plus an hour for the toss, interval and tea; 2 to 12 hours. */
export function estimateDurationMinutes(oversPerInnings: number): number {
  const raw = Math.round((oversPerInnings * 2 * 5 + 60) / 30) * 30
  return Math.min(12 * 60, Math.max(2 * 60, raw))
}

export function matchUid(matchId: string, siteOrigin: string): string {
  let host = 'fixtures.invalid'
  try { host = new URL(siteOrigin).hostname || host } catch { /* no usable origin */ }
  return `match-${matchId}@${host}`
}

export function matchUrl(matchId: string, siteOrigin: string): string {
  return `${siteOrigin}/matches/${matchId}`
}

export function matchSummary(m: CalendarMatch, ctx: CalendarContext): string {
  const base = `${ctx.clubShortName} vs ${m.opponent?.canonical_name ?? 'TBC'}`
  if (m.status === 'cancelled') return `${base} (cancelled)`
  if (m.status === 'abandoned') return `${base} (abandoned)`
  return base
}

export function matchLocation(m: CalendarMatch): string | undefined {
  const g = m.ground
  if (!g?.name) return undefined
  return g.location && g.location.trim() && g.location.trim() !== g.name ? `${g.name}, ${g.location.trim()}` : g.name
}

function matchDescription(m: CalendarMatch, ctx: CalendarContext): string {
  const lines: string[] = []
  lines.push(matchLabel(m))
  lines.push(m.match_format === 't20' ? 'T20' : `${m.overs_per_innings} overs per side`)
  if (m.status === 'completed' && m.result_text) lines.push(`Result: ${m.result_text}`)
  if (m.status === 'cancelled') lines.push('This match has been cancelled.')
  if (m.status === 'abandoned') lines.push('This match was abandoned.')
  lines.push(matchUrl(m.id, ctx.siteOrigin))
  return lines.join('\n')
}

export function matchEnd(m: CalendarMatch): Date {
  return new Date(new Date(m.match_date).getTime() + estimateDurationMinutes(m.overs_per_innings) * MIN)
}

export function matchToEvent(m: CalendarMatch, ctx: CalendarContext): IcsEvent {
  const stamp = new Date(m.updated_at)
  const status: IcsStatus = m.status === 'cancelled' ? 'CANCELLED' : 'CONFIRMED'
  return {
    uid: matchUid(m.id, ctx.siteOrigin),
    start: new Date(m.match_date),
    end: matchEnd(m),
    stamp,
    summary: matchSummary(m, ctx),
    description: matchDescription(m, ctx),
    location: matchLocation(m),
    url: matchUrl(m.id, ctx.siteOrigin),
    status,
    sequence: Math.max(0, Math.floor((stamp.getTime() - SEQUENCE_EPOCH) / 1000)),
    categories: [m.team.category === 'junior' ? 'Junior' : 'Senior'],
  }
}

/** Google Calendar "create event" link (times in UTC, so it is right in any viewer's zone). */
export function googleCalendarUrl(m: CalendarMatch, ctx: CalendarContext): string {
  const q = new URLSearchParams({
    action: 'TEMPLATE',
    text: matchSummary(m, ctx),
    dates: `${formatUtc(new Date(m.match_date))}/${formatUtc(matchEnd(m))}`,
    details: matchDescription(m, ctx),
  })
  const loc = matchLocation(m)
  if (loc) q.set('location', loc)
  return `https://calendar.google.com/calendar/render?${q.toString()}`
}

export interface FeedFilter { category?: 'senior' | 'junior'; competition?: string; team?: string }

/** Path (with query) of the subscribable feed for a filter, or of the single-event download when `matchId` is given. */
export function calendarPath(opts: FeedFilter & { matchId?: string } = {}): string {
  const q = new URLSearchParams()
  if (opts.matchId) q.set('match', opts.matchId)
  else {
    if (opts.category) q.set('category', opts.category)
    if (opts.competition) q.set('competition', opts.competition)
    if (opts.team) q.set('team', opts.team)
  }
  const s = q.toString()
  return `/api/calendar.ics${s ? `?${s}` : ''}`
}

/** `webcal://host/path` for "Subscribe" (calendar apps treat it as a subscription). */
export function webcalUrl(origin: string, path: string): string {
  return `${origin.replace(/^https?:/i, 'webcal:')}${path}`
}
