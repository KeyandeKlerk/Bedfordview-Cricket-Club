import { test, expect } from '@playwright/test'
import { signInAs, tag } from '../helpers/db'
import { createJuniorCompetition, createMatch, squadIds } from '../helpers/cricket'
import { announceSelection, saveSelection } from '@/lib/db/availability'

/**
 * P4-6 / P4-7: the public ICS feed (content type, VEVENT of a fresh junior fixture, filters, single-event download)
 * and the add-to-calendar / WhatsApp share controls on /fixtures and /matches/[id], with public names only.
 */
let matchId = ''
let opponentLine = ''

test.beforeAll(async () => {
  const ids = await squadIds()
  const comp = await createJuniorCompetition(`E2E Cal ${tag()}`)
  const m = await createMatch({ xiSize: 2, inDays: 12, competitionId: comp })
  matchId = m.id
  const coach = await signInAs('coach')
  await saveSelection(coach, m.id, [{ player_id: ids.Jamie, position: 1 }, { player_id: ids.Kai, position: 2 }])
  await announceSelection(coach, m.id)
  opponentLine = 'LDCC vs Hillcrest CC'
})

test('feed: text/calendar with a CRLF VEVENT for the fixture, short shared cache, unfolded and escaped', async ({ request }) => {
  const res = await request.get('/api/calendar.ics')
  expect(res.status()).toBe(200)
  expect(res.headers()['content-type']).toContain('text/calendar')
  expect(res.headers()['cache-control']).toMatch(/s-maxage=\d+/)
  const body = await res.text()
  expect(body.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n')).toBe(true)
  expect(body.endsWith('END:VCALENDAR\r\n')).toBe(true)
  const unfolded = body.replace(/\r\n /g, '')
  expect(unfolded).toMatch(new RegExp(`UID:match-${matchId}@`))
  const event = unfolded.split('BEGIN:VEVENT\r\n').find((e) => e.includes(`UID:match-${matchId}@`))!
  expect(event).toContain(`SUMMARY:${opponentLine}`)
  expect(event).toMatch(/DTSTART:\d{8}T\d{6}Z/)
  expect(event).toMatch(/LOCATION:.+/)
  expect(event).toContain(`URL:`)
  expect(event).toContain(`/matches/${matchId}`)
  expect(event).toContain('CATEGORIES:Junior')
  expect(event).toContain('STATUS:CONFIRMED')
})

test('feed filters: category and competition narrow the feed, bad input is a 400', async ({ request }) => {
  const junior = await (await request.get('/api/calendar.ics?category=junior')).text()
  expect(junior).toContain(`UID:match-${matchId}@`)
  const senior = await (await request.get('/api/calendar.ics?category=senior')).text()
  expect(senior).not.toContain(`UID:match-${matchId}@`)
  expect(senior).toContain('BEGIN:VEVENT') // the seeded senior fixtures
  expect((await request.get('/api/calendar.ics?category=other')).status()).toBe(400)
  expect((await request.get('/api/calendar.ics?competition=nope')).status()).toBe(400)
})

test('single event download: attachment with one VEVENT; unknown match is 404', async ({ request }) => {
  const res = await request.get(`/api/calendar.ics?match=${matchId}`)
  expect(res.status()).toBe(200)
  expect(res.headers()['content-disposition']).toContain('attachment')
  const body = await res.text()
  expect(body.match(/BEGIN:VEVENT/g)).toHaveLength(1)
  expect((await request.get('/api/calendar.ics?match=00000000-0000-4000-8000-000000000000')).status()).toBe(404)
})

test('/matches: subscribe control follows the category; a fixture row offers its .ics; the match page has calendar and WhatsApp links', async ({ page }) => {
  await page.goto('/matches?view=upcoming&category=junior')
  const sub = page.getByTestId('calendar-subscribe')
  await expect(sub.getByRole('link', { name: /Subscribe/ })).toHaveAttribute('href', /^webcal:\/\/.+\/api\/calendar\.ics\?category=junior$/)
  await page.getByRole('listitem').filter({ has: page.locator(`a[href="/matches/${matchId}"]`) }).getByRole('button', { name: /^Actions for/ }).click()
  const ics = page.getByRole('link', { name: 'Add to calendar' })
  await expect(ics).toHaveAttribute('href', `/api/calendar.ics?match=${matchId}`)
  await expect(ics).toHaveAttribute('download', '')
  await page.goto(`/matches/${matchId}`)
  const card = page.getByTestId('fixture-actions')
  await card.locator('summary').click()
  await expect(card.getByRole('link', { name: 'Download .ics' })).toBeVisible()
  await expect(card.getByRole('link', { name: 'Google Calendar' })).toHaveAttribute('href', /^https:\/\/calendar\.google\.com\/calendar\/render\?action=TEMPLATE&text=LDCC\+vs\+Hillcrest\+CC&dates=\d{8}T\d{6}Z%2F\d{8}T\d{6}Z/)
  const wa = await card.getByRole('link', { name: 'WhatsApp' }).getAttribute('href')
  expect(wa).toMatch(/^https:\/\/wa\.me\/\?text=/)
  const text = decodeURIComponent(wa!.split('?text=')[1])
  expect(text).toContain(opponentLine)
  expect(text).toMatch(/📅 \w{3} \d{1,2} \w{3} \d{4}, \d{2}:\d{2}/)
  expect(text).toContain(`/matches/${matchId}`)
})

test('/matches/[id]: calendar + share controls and the announced team with public names only; Open Graph tags', async ({ page }) => {
  await page.goto(`/matches/${matchId}`)
  await expect(page.getByTestId('fixture-actions')).toBeVisible()
  const xi = page.getByTestId('announced-xi')
  await expect(xi).toContainText('Jamie L.')
  await expect(xi).not.toContainText('Lewis')
  const href = await xi.getByRole('link', { name: /Share team on WhatsApp/ }).getAttribute('href')
  const text = decodeURIComponent(href!.split('?text=')[1])
  expect(text).toContain('team announced')
  expect(text).toContain('1. Jamie L.')
  expect(text).not.toContain('Lewis')
  expect(text).toContain(`/matches/${matchId}`)
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', opponentLine)
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', /opengraph-image/)
  await expect(page.locator('meta[property="og:description"]')).toHaveAttribute('content', /20\d\d/)
})
