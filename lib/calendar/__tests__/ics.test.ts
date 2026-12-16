import { describe, expect, it } from 'vitest'
import { buildCalendar, escapeText, foldLine, formatUtc } from '../ics'
import {
  calendarPath, estimateDurationMinutes, googleCalendarUrl, matchToEvent, matchUid, webcalUrl, type CalendarMatch,
} from '../events'

const ctx = { clubShortName: 'BCC', siteOrigin: 'https://club.example.com' }
const base: CalendarMatch = {
  id: '11111111-2222-3333-4444-555555555555',
  match_date: '2026-12-20T11:00:00+00:00',
  match_format: 't20',
  overs_per_innings: 20,
  status: 'upcoming',
  result_text: null,
  updated_at: '2026-12-01T08:00:00Z',
  opponent: { canonical_name: 'Wanderers; "A" XI, Ltd' },
  ground: { name: 'Main Oval', location: '1 Cricket Rd, Town' },
  competition: { name: 'Premier League' }, team: { name: '1st XI', category: 'senior' },
}

describe('escapeText', () => {
  it('escapes backslash, semicolon, comma and newlines', () => {
    expect(escapeText('a\\b;c,d\ne\r\nf')).toBe(String.raw`a\\b\;c\,d\ne\nf`)
  })
  it('drops control characters', () => {
    expect(escapeText('a\u0007b\u0000c')).toBe('abc')
  })
})

describe('foldLine', () => {
  it('leaves short lines alone', () => {
    expect(foldLine('SUMMARY:short')).toBe('SUMMARY:short')
  })
  it('folds at 75 octets with a leading space on continuations', () => {
    const folded = foldLine('DESCRIPTION:' + 'x'.repeat(200))
    const parts = folded.split('\r\n')
    expect(parts[0].length).toBe(75)
    expect(parts.slice(1).every((p) => p.startsWith(' ') && p.length <= 75)).toBe(true)
    expect(parts.join('').replace(/ /g, '')).toBe('DESCRIPTION:' + 'x'.repeat(200))
  })
  it('never splits a multi-byte character and stays within 75 octets', () => {
    const line = 'SUMMARY:' + 'é🏏'.repeat(40)
    const folded = foldLine(line)
    const enc = new TextEncoder()
    for (const part of folded.split('\r\n')) expect(enc.encode(part).length).toBeLessThanOrEqual(75)
    expect(folded.split('\r\n').map((p, i) => (i ? p.slice(1) : p)).join('')).toBe(line)
  })
})

describe('formatUtc', () => {
  it('writes basic-format UTC', () => {
    expect(formatUtc(new Date('2026-12-20T08:05:09Z'))).toBe('20261220T080509Z')
  })
})

describe('matchToEvent / buildCalendar', () => {
  it('builds a stable, CRLF-terminated VEVENT in UTC', () => {
    const cal = buildCalendar({ prodId: '-//club.example.com//Club-fixtures//EN', name: 'BCC, fixtures', timezone: 'Africa/Johannesburg', events: [matchToEvent(base, ctx)] })
    expect(cal.endsWith('\r\n')).toBe(true)
    expect(cal.split('\r\n').every((l) => !l.includes('\n'))).toBe(true)
    expect(cal).toContain('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n')
    expect(cal).toContain('X-WR-CALNAME:BCC\\, fixtures')
    expect(cal).toContain('X-WR-TIMEZONE:Africa/Johannesburg')
    expect(cal).toContain('UID:match-11111111-2222-3333-4444-555555555555@club.example.com')
    expect(cal).toContain('DTSTART:20261220T110000Z')
    expect(cal).toContain('DTSTAMP:20261201T080000Z')
    expect(cal).toContain(String.raw`SUMMARY:BCC vs Wanderers\; "A" XI\, Ltd`)
    expect(cal).toContain('DTEND:20261220T153000Z')
    expect(cal).toContain('LOCATION:Main Oval\\, 1 Cricket Rd\\, Town')
    expect(cal).toContain('URL:https://club.example.com/matches/11111111-2222-3333-4444-555555555555')
    expect(cal).toContain('STATUS:CONFIRMED')
    expect(cal).toContain('CATEGORIES:Senior')
  })

  it('is deterministic: same row, same output; UID survives a reschedule while SEQUENCE grows', () => {
    const a = matchToEvent(base, ctx)
    const b = matchToEvent({ ...base }, ctx)
    expect(buildCalendar({ prodId: 'p', name: 'n', events: [a] })).toBe(buildCalendar({ prodId: 'p', name: 'n', events: [b] }))
    const moved = matchToEvent({ ...base, match_date: '2026-12-21T11:00:00Z', updated_at: '2026-12-05T08:00:00Z' }, ctx)
    expect(moved.uid).toBe(a.uid)
    expect(moved.sequence!).toBeGreaterThan(a.sequence!)
    expect(matchUid(base.id, ctx.siteOrigin)).toBe(a.uid)
  })

  it('marks cancelled matches STATUS:CANCELLED and abandoned ones in the summary', () => {
    const c = matchToEvent({ ...base, status: 'cancelled' }, ctx)
    expect(c.status).toBe('CANCELLED')
    expect(c.summary).toContain('(cancelled)')
    expect(matchToEvent({ ...base, status: 'abandoned' }, ctx).summary).toContain('(abandoned)')
  })

  it('puts the result in the description of a completed match', () => {
    const e = matchToEvent({ ...base, status: 'completed', result_text: 'BCC won by 5 wickets' }, ctx)
    expect(e.description).toContain('Result: BCC won by 5 wickets')
  })

  it('omits LOCATION when there is no ground and does not repeat a location equal to the name', () => {
    expect(buildCalendar({ prodId: 'p', name: 'n', events: [matchToEvent({ ...base, ground: null }, ctx)] })).not.toContain('LOCATION')
    expect(matchToEvent({ ...base, ground: { name: 'Oval', location: 'Oval' } }, ctx).location).toBe('Oval')
  })

  it('folds a long description line', () => {
    const e = matchToEvent({ ...base, competition: { name: 'C'.repeat(150) }, team: { name: '1st XI', category: 'junior' } }, ctx)
    const cal = buildCalendar({ prodId: 'p', name: 'n', events: [e] })
    for (const l of cal.split('\r\n')) expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75)
    expect(cal).toContain('CATEGORIES:Junior')
  })
})

describe('durations and links', () => {
  it('estimates playing time from the overs', () => {
    expect(estimateDurationMinutes(20)).toBe(270)
    expect(estimateDurationMinutes(1)).toBe(120)
    expect(estimateDurationMinutes(100)).toBe(720)
  })
  it('builds a Google Calendar link in UTC', () => {
    const u = new URL(googleCalendarUrl(base, ctx))
    expect(u.origin + u.pathname).toBe('https://calendar.google.com/calendar/render')
    expect(u.searchParams.get('action')).toBe('TEMPLATE')
    expect(u.searchParams.get('dates')).toBe('20261220T110000Z/20261220T153000Z')
    expect(u.searchParams.get('location')).toContain('Main Oval')
  })
  it('builds feed paths and webcal URLs', () => {
    expect(calendarPath()).toBe('/api/calendar.ics')
    expect(calendarPath({ category: 'junior' })).toBe('/api/calendar.ics?category=junior')
    expect(calendarPath({ matchId: 'abc' })).toBe('/api/calendar.ics?match=abc')
    expect(webcalUrl('https://x.test', '/api/calendar.ics')).toBe('webcal://x.test/api/calendar.ics')
    expect(webcalUrl('http://localhost:3000', '/a')).toBe('webcal://localhost:3000/a')
  })
})

it('the feed for one team', () => {
  expect(calendarPath({ team: 't1' })).toBe('/api/calendar.ics?team=t1')
})
