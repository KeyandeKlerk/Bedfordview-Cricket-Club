/**
 * Minimal RFC 5545 (iCalendar) writer: TEXT escaping, 75-octet line folding (UTF-8 safe), CRLF line ends.
 * Times are written in UTC (`…Z`), so no VTIMEZONE block is needed and every client shows the right local time.
 */

export type IcsStatus = 'CONFIRMED' | 'TENTATIVE' | 'CANCELLED'

export interface IcsEvent {
  /** Globally unique and stable for the event's lifetime (rescheduling must keep it). */
  uid: string
  start: Date
  end: Date
  /** DTSTAMP: when this representation was produced; we use the source row's last change so output is deterministic. */
  stamp: Date
  summary: string
  description?: string
  location?: string
  url?: string
  status?: IcsStatus
  /** Revision number; must not decrease when the event changes. */
  sequence?: number
  categories?: string[]
}

export interface IcsCalendar {
  /** PRODID, e.g. `-//example.com//Club calendar//EN`. */
  prodId: string
  name: string
  /** IANA zone shown to clients that read X-WR-TIMEZONE (informational; event times are UTC). */
  timezone?: string
  /** Hint for how often subscribers should refresh. */
  refreshHours?: number
  events: IcsEvent[]
}

const CRLF = '\r\n'

/** Escapes a TEXT value: backslash, semicolon, comma and newlines; drops other control characters. */
export function escapeText(value: string): string {
  return value
    .replace(/\r\n|\r/g, '\n')
    .replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\n/g, '\\n')
}

/** A URI/param-safe value: no whitespace or control characters. */
function cleanUri(value: string): string {
  return value.replace(/[\u0000- \u007F]/g, '')
}

/** Folds a content line at 75 octets (UTF-8); continuation lines start with one space. Never splits a character. */
export function foldLine(line: string): string {
  const enc = new TextEncoder()
  if (enc.encode(line).length <= 75) return line
  const out: string[] = []
  let cur = ''
  let curBytes = 0
  let limit = 75 // first line 75 octets; continuation lines carry a leading space so 74 of content
  for (const ch of line) {
    const n = enc.encode(ch).length
    if (curBytes + n > limit) {
      out.push(cur)
      cur = ''
      curBytes = 0
      limit = 74
    }
    cur += ch
    curBytes += n
  }
  if (cur) out.push(cur)
  return out.join(CRLF + ' ')
}

/** `20261220T083000Z` */
export function formatUtc(d: Date): string {
  const p = (n: number, w = 2) => String(n).padStart(w, '0')
  return `${p(d.getUTCFullYear(), 4)}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}T${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}Z`
}

function eventLines(e: IcsEvent): string[] {
  const lines = [
    'BEGIN:VEVENT',
    `UID:${cleanUri(e.uid)}`,
    `DTSTAMP:${formatUtc(e.stamp)}`,
    `LAST-MODIFIED:${formatUtc(e.stamp)}`,
    `DTSTART:${formatUtc(e.start)}`,
    `DTEND:${formatUtc(e.end)}`,
    `SUMMARY:${escapeText(e.summary)}`,
  ]
  if (e.description) lines.push(`DESCRIPTION:${escapeText(e.description)}`)
  if (e.location) lines.push(`LOCATION:${escapeText(e.location)}`)
  if (e.url) lines.push(`URL:${cleanUri(e.url)}`)
  if (e.categories?.length) lines.push(`CATEGORIES:${e.categories.map(escapeText).join(',')}`)
  lines.push(`STATUS:${e.status ?? 'CONFIRMED'}`)
  lines.push(`SEQUENCE:${Math.max(0, Math.floor(e.sequence ?? 0))}`)
  lines.push('TRANSP:OPAQUE')
  lines.push('END:VEVENT')
  return lines
}

/** Serialises a calendar: CRLF-terminated, folded lines. */
export function buildCalendar(cal: IcsCalendar): string {
  const hours = Math.max(1, Math.floor(cal.refreshHours ?? 1))
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:${cleanUri(cal.prodId)}`,
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeText(cal.name)}`,
    ...(cal.timezone ? [`X-WR-TIMEZONE:${cleanUri(cal.timezone)}`] : []),
    `REFRESH-INTERVAL;VALUE=DURATION:PT${hours}H`,
    `X-PUBLISHED-TTL:PT${hours}H`,
    ...cal.events.flatMap(eventLines),
    'END:VCALENDAR',
  ]
  return lines.map(foldLine).join(CRLF) + CRLF
}
