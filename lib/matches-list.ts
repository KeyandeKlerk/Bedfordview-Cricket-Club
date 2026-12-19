// The /matches list (redesign §5.2): fixtures, results and live matches in one page. Pure helpers, unit-tested.
import type { BadgeTone } from '@/components/ui/Badge'

type Side = 'home' | 'away'
type ListMatch = {
  match_date: string
  our_team_side: Side
  result_type: 'win' | 'loss' | 'tie' | 'no_result' | 'abandoned' | 'draw' | null
  winning_side: Side | null
  opponent?: { canonical_name: string } | null
}

/** The result as one word and a tone, from the structured result (never parsed from text). Null: no result yet. */
export function matchOutcome(m: Pick<ListMatch, 'result_type' | 'winning_side' | 'our_team_side'>): { word: string; tone: BadgeTone } | null {
  switch (m.result_type) {
    case 'win': return m.winning_side === m.our_team_side ? { word: 'Won', tone: 'good' } : { word: 'Lost', tone: 'bad' }
    case 'loss': return { word: 'Lost', tone: 'bad' }
    case 'tie': return { word: 'Tied', tone: 'neutral' }
    case 'draw': return { word: 'Drawn', tone: 'neutral' }
    case 'no_result': return { word: 'No result', tone: 'neutral' }
    case 'abandoned': return { word: 'Abandoned', tone: 'neutral' }
    default: return null
  }
}

/** "Club v Opponent" with the home side first, as a scoreboard reads (B1: the club is not always home). */
export function fixtureTitle(m: Pick<ListMatch, 'our_team_side' | 'opponent'>, clubName: string): string {
  const opp = m.opponent?.canonical_name ?? 'Opposition'
  return m.our_team_side === 'home' ? `${clubName} v ${opp}` : `${opp} v ${clubName}`
}

function fields(iso: string, timezone: string | undefined): Record<string, string> {
  const get = (tz: string) => Object.fromEntries(new Intl.DateTimeFormat('en-ZA', {
    timeZone: tz, weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(iso)).map((p) => [p.type, p.value.replace(/\./g, '')]))
  try { return get(timezone || 'UTC') } catch { return get('UTC') }
}

/** "Thu 24 Dec, 07:47" in the club's timezone (copy rules, §8). */
export function whenText(iso: string, timezone?: string): string {
  const f = fields(iso, timezone)
  return `${f.weekday} ${f.day} ${f.month}, ${f.hour}:${f.minute}`
}

/** "Sat 22 Nov" in the club's timezone. */
export function dayText(iso: string, timezone?: string): string {
  const f = fields(iso, timezone)
  return `${f.weekday} ${f.day} ${f.month}`
}

function monthText(iso: string, timezone?: string): string {
  const get = (tz: string) => new Intl.DateTimeFormat('en-ZA', { timeZone: tz, month: 'long', year: 'numeric' }).format(new Date(iso))
  try { return get(timezone || 'UTC') } catch { return get('UTC') }
}

/** Matches grouped by month ("December 2026"), keeping the order they came in. */
export function groupByMonth<T extends Pick<ListMatch, 'match_date'>>(matches: T[], timezone?: string): { month: string; matches: T[] }[] {
  const groups: { month: string; matches: T[] }[] = []
  for (const m of matches) {
    const month = monthText(m.match_date, timezone)
    const last = groups[groups.length - 1]
    if (last?.month === month) last.matches.push(m)
    else groups.push({ month, matches: [m] })
  }
  return groups
}

export type MatchesView = 'upcoming' | 'results'

/** Upcoming when a fixture is within a week (or there are no results), otherwise results. */
export function defaultView(fixtures: Pick<ListMatch, 'match_date'>[], resultCount: number, now: Date): MatchesView {
  const week = now.getTime() + 7 * 24 * 3600 * 1000
  if (fixtures.some((f) => new Date(f.match_date).getTime() <= week)) return 'upcoming'
  return resultCount > 0 ? 'results' : 'upcoming'
}

export function parseView(v: string | null | undefined): MatchesView | null {
  return v === 'upcoming' || v === 'results' ? v : null
}

type LiveState = { innings_id: string; batting_side: Side; status: string; legal_balls: number | null; total_runs: number | null; wickets: number | null }

/**
 * One line for a live match: the side batting now (or last), its score and overs, then the chase when there is a
 * target ("Kempton Park CC 87/3 (12.4 ov) · need 45 from 44 balls"). Null before the first innings starts.
 */
export function liveScoreLine(
  m: Pick<ListMatch, 'our_team_side' | 'opponent'> & { overs_per_innings: number | null },
  innings: LiveState[],
  inningsRows: { id: string; target: number | null }[],
  clubName: string,
): string | null {
  const active = innings.find((i) => i.status === 'in_progress') ?? innings[innings.length - 1]
  if (!active) return null
  const balls = active.legal_balls ?? 0
  const runs = active.total_runs ?? 0
  const side = active.batting_side === m.our_team_side ? clubName : m.opponent?.canonical_name ?? 'Opposition'
  const score = `${side} ${runs}/${active.wickets ?? 0} (${Math.floor(balls / 6)}.${balls % 6} ov)`
  const target = inningsRows.find((r) => r.id === active.innings_id)?.target
  if (!target) return score
  const need = target - runs
  const left = (m.overs_per_innings ?? 20) * 6 - balls
  if (need <= 0) return `${score} · target ${target} reached`
  return `${score} · need ${need} from ${left} ${left === 1 ? 'ball' : 'balls'}`
}
