/**
 * Pure builders for the text people share (WhatsApp, Web Share, copy). Public data only: names must come from the
 * public views (`public_players` / `public_match_players`), which already apply the junior display rules.
 */

export interface ShareMatch {
  id: string
  match_date: string
  opponent: string
  ground?: string | null
  competition?: string | null
}

export interface ShareContext {
  clubShortName: string
  /** Public origin, no trailing slash. */
  siteOrigin: string
  /** IANA zone the club plays in; dates are written in it whatever the sharer's device says. */
  timezone?: string
}

export function matchLink(matchId: string, siteOrigin: string): string {
  return `${siteOrigin}/matches/${matchId}`
}

/** `Sat 20 Dec 2026` and `13:00` in the given zone (falls back to UTC when the zone is unknown). */
export function formatWhen(iso: string, timezone?: string): { date: string; time: string } {
  const d = new Date(iso)
  const fmt = (zone: string) => {
    const parts = new Intl.DateTimeFormat('en-ZA', {
      timeZone: zone, weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(d)
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? ''
    return { date: `${get('weekday')} ${get('day')} ${get('month')} ${get('year')}`.replace(/\./g, ''), time: `${get('hour')}:${get('minute')}` }
  }
  try { return fmt(timezone || 'UTC') } catch { return fmt('UTC') }
}

function vs(ctx: ShareContext, m: ShareMatch) {
  return `${ctx.clubShortName} vs ${m.opponent}`
}

export function fixtureShareText(m: ShareMatch, ctx: ShareContext): string {
  const when = formatWhen(m.match_date, ctx.timezone)
  const lines = [`🏏 ${vs(ctx, m)}`, `📅 ${when.date}, ${when.time}`]
  if (m.ground) lines.push(`📍 ${m.ground}`)
  if (m.competition) lines.push(`🏆 ${m.competition}`)
  lines.push(matchLink(m.id, ctx.siteOrigin))
  return lines.join('\n')
}

export interface ShareXiEntry {
  /** Public display name; null when the public view hides this player (e.g. a hidden junior). */
  name: string | null
  role: string
  position: number | null
}

/** The announced XI by batting position, then 12th man and reserves. Hidden names are left out and counted. */
export function selectionShareText(m: ShareMatch, entries: ShareXiEntry[], ctx: ShareContext): string {
  const when = formatWhen(m.match_date, ctx.timezone)
  const byPos = (a: ShareXiEntry, b: ShareXiEntry) => (a.position ?? 99) - (b.position ?? 99)
  const xi = entries.filter((e) => e.role === 'player').sort(byPos)
  const twelfth = entries.filter((e) => e.role === '12th_man')
  const reserves = entries.filter((e) => e.role === 'reserve')
  const named = (list: ShareXiEntry[]) => list.filter((e) => e.name).map((e) => e.name as string)
  const hidden = (list: ShareXiEntry[]) => list.filter((e) => !e.name).length

  const lines = [`🏏 ${vs(ctx, m)}: team announced`, `📅 ${when.date}, ${when.time}`]
  if (m.ground) lines.push(`📍 ${m.ground}`)
  lines.push('', 'Playing XI:')
  named(xi).forEach((n, i) => lines.push(`${i + 1}. ${n}`))
  if (hidden(xi) > 0) lines.push(`+ ${hidden(xi)} more`)
  const extra = (label: string, list: ShareXiEntry[]) => {
    const n = named(list)
    const h = hidden(list)
    if (n.length || h) lines.push(`${label}: ${[...n, ...(h ? [`${h} more`] : [])].join(', ')}`)
  }
  extra('12th man', twelfth)
  extra('Reserves', reserves)
  lines.push('', matchLink(m.id, ctx.siteOrigin))
  return lines.join('\n')
}

export interface ShareInnings {
  side: 'home' | 'away'
  runs: number
  wickets: number
  /** Legal balls bowled. */
  balls: number
}

export function oversText(balls: number): string {
  return `${Math.floor(balls / 6)}.${balls % 6}`
}

/** Result with a score line per innings (`Team 142/6 (20.0)`), the result sentence and the scorecard link. */
export function resultShareText(
  m: ShareMatch & { resultText: string | null; ourSide: 'home' | 'away'; ourScore?: string | null; theirScore?: string | null },
  innings: ShareInnings[],
  ctx: ShareContext,
): string {
  const lines = [`🏏 ${vs(ctx, m)}`]
  for (const i of innings) {
    const team = i.side === m.ourSide ? ctx.clubShortName : m.opponent
    lines.push(`${team}: ${i.runs}/${i.wickets} (${oversText(i.balls)} ov)`)
  }
  // A result entered by hand has no innings, only the two scores as typed.
  if (innings.length === 0) {
    if (m.ourScore) lines.push(`${ctx.clubShortName}: ${m.ourScore}`)
    if (m.theirScore) lines.push(`${m.opponent}: ${m.theirScore}`)
  }
  if (m.resultText) lines.push(`✅ ${m.resultText}`)
  lines.push(matchLink(m.id, ctx.siteOrigin))
  return lines.join('\n')
}

export function whatsappUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`
}
