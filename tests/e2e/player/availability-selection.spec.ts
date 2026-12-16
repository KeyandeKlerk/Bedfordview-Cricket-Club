import { test, expect } from '@playwright/test'
import { signInAs, tag } from '../helpers/db'
import { createMatch } from '../helpers/cricket'
import { authFile } from '../helpers/personas'
import { createWindow, setMatchesWindow } from '@/lib/db/availability'
import { listSeasons } from '@/lib/db/club'

/**
 * availability_selection_confirm: the player marks themselves available on a fresh window; the coach sees it on
 * the selection screen, picks the XI (2-a-side fixture) and announces; the player is notified and confirms.
 */
let windowId = ''
let matchId = ''
const title = `E2E availability ${tag()}`

test.beforeAll(async () => {
  const coach = await signInAs('coach')
  const [season] = await listSeasons(coach)
  const day = (n: number) => new Date(Date.now() + n * 86_400_000)
  const w = await createWindow(coach, {
    season_id: season.id, title,
    starts_on: day(10).toISOString().slice(0, 10), ends_on: day(11).toISOString().slice(0, 10),
    deadline: day(8).toISOString(),
  })
  windowId = w.id
  const m = await createMatch({ xiSize: 2, inDays: 10 })
  matchId = m.id
  await setMatchesWindow(coach, [m.id], w.id)
})

test('player available → coach selects and announces → player confirms', async ({ page, browser }) => {
  await page.goto(`/availability/${windowId}`)
  await expect(page.locator('body')).toContainText(title)
  await page.getByRole('button', { name: /Available/ }).first().click()
  await expect(page.getByText('Response saved.')).toBeVisible()

  const coachCtx = await browser.newContext({ storageState: authFile('coach') })
  const coach = await coachCtx.newPage()
  await coach.goto(`/admin/matches/${matchId}/select`)
  const pat = coach.locator('.sx-player-row', { hasText: 'Pat Player' })
  await expect(pat).toContainText('✓ Available')
  await pat.click()
  await coach.locator('.sx-player-row', { hasText: 'Alex Adams' }).click()
  await expect(coach.locator('.sx-footer-count')).toContainText('2 / 2 selected')
  await coach.getByRole('button', { name: 'Announce →' }).click()
  await expect(coach.getByText('Selection announced!')).toBeVisible()
  // P4-7: the announced team can be shared straight away (WhatsApp deep link with public names).
  const share = coach.getByTestId('announced-xi').getByRole('link', { name: /Share team on WhatsApp/ })
  await expect(share).toHaveAttribute('href', /^https:\/\/wa\.me\/\?text=.*Pat/)
  await coachCtx.close()

  await page.goto('/notifications')
  await expect(page.locator('body')).toContainText(/selected/i)

  await page.goto(`/selection/${matchId}`)
  await expect(page.locator('.team-list')).toContainText('Alex')
  await expect(page.getByTestId('fixture-actions').locator('a[href^="/api/calendar.ics?match="]')).toHaveAttribute('href', `/api/calendar.ics?match=${matchId}`)
  await expect(page.getByTestId('announced-xi').getByRole('link', { name: /Share team on WhatsApp/ })).toBeVisible()
  await page.getByRole('button', { name: /CONFIRM I'LL PLAY/ }).click()
  await expect(page.locator('.confirmed-banner')).toBeVisible()
  await page.reload()
  await expect(page.locator('.confirmed-banner')).toBeVisible()
})
