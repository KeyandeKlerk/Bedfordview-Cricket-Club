import { test, expect } from '@playwright/test'
import { signInAs, tag } from '../helpers/db'
import { createMatch } from '../helpers/cricket'
import { authFile } from '../helpers/personas'
import { createWindow, setMatchesWindow } from '@/lib/db/availability'
import { listSeasons } from '@/lib/db/club'

/**
 * P4-5 per-match availability: a window covers a Saturday and a Sunday fixture; the player answers each
 * differently, the coach sees each match's answer on the window page, and the selection screen for each match
 * shows that match's answer.
 */
let windowId = ''
let satId = ''
let sunId = ''
const title = `E2E per-match ${tag()}`

test.beforeAll(async () => {
  const coach = await signInAs('coach')
  const [season] = await listSeasons(coach)
  const day = (n: number) => new Date(Date.now() + n * 86_400_000)
  const w = await createWindow(coach, {
    season_id: season.id, title,
    starts_on: day(20).toISOString().slice(0, 10), ends_on: day(21).toISOString().slice(0, 10),
    deadline: day(18).toISOString(),
  })
  windowId = w.id
  satId = (await createMatch({ xiSize: 2, inDays: 20, opponent: 'Hillcrest CC' })).id
  sunId = (await createMatch({ xiSize: 2, inDays: 21, opponent: 'Hillcrest CC' })).id
  await setMatchesWindow(coach, [satId, sunId], w.id)
})

test.use({ viewport: { width: 320, height: 640 } })

test('player answers each match; coach sees it per match and on the selection screen', async ({ page, browser }) => {
  await page.goto(`/availability/${windowId}`)
  await expect(page.locator('body')).toContainText(title)
  await expect(page.getByRole('status').filter({ hasText: '0 of 2 matches answered' })).toBeVisible()
  const cards = page.getByRole('group')
  const sat = cards.nth(1)
  const sun = cards.nth(2)
  await sat.getByRole('button', { name: 'Available', exact: true }).click()
  await expect(sat.getByRole('button', { name: 'Available', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await sun.getByRole('button', { name: 'Unavailable', exact: true }).click()
  await expect(sun.getByRole('button', { name: 'Unavailable', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('status').filter({ hasText: '2 of 2 matches answered' })).toBeVisible()
  // no horizontal overflow at 320px
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await page.reload()
  await expect(page.getByRole('group').nth(1).getByRole('button', { name: 'Available', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('group').nth(2).getByRole('button', { name: 'Unavailable', exact: true })).toHaveAttribute('aria-pressed', 'true')

  const coachCtx = await browser.newContext({ storageState: authFile('coach'), viewport: { width: 390, height: 800 } })
  const coach = await coachCtx.newPage()
  await coach.goto(`/admin/availability/${windowId}`)
  const tabs = coach.getByRole('tab')
  await expect(tabs).toHaveCount(2)
  const patRow = coach.locator('.avd-player-row', { hasText: 'Pat Player' })
  await tabs.nth(0).click()
  await expect(patRow).toContainText('Available')
  await tabs.nth(1).click()
  await expect(patRow).toContainText('Unavailable')

  await coach.goto(`/admin/matches/${satId}/select`)
  await expect(coach.locator('.sx-player-row', { hasText: 'Pat Player' })).toContainText('✓ Available')
  await coach.goto(`/admin/matches/${sunId}/select`)
  await expect(coach.locator('.sx-player-row', { hasText: 'Pat Player' })).toContainText('✗ Unavailable')
  await coachCtx.close()
})
