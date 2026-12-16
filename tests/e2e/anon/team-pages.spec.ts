import { expect, test } from '@playwright/test'
import { createTeam } from '@/lib/db/club'
import { createMatch, ScriptedScorer, squadIds } from '../helpers/cricket'
import { signInAs, tag } from '../helpers/db'

/** Team pages (roadmap 2.3), as a visitor on a phone: the team's page, then its fixtures, results, statistics and calendar. */
test.use({ viewport: { width: 375, height: 720 } })

test('a visitor follows one team', async ({ page }) => {
  const t = tag()
  const admin = await signInAs('admin')
  const make = (name: string) => createTeam(admin, { name, short_name: null, category: 'senior', age_group: null, is_active: true })
  const mine = await make(`Alpha ${t}`)
  const other = await make(`Beta ${t}`)
  const next = await createMatch({ inDays: 9, teamId: mine.id, opponent: 'Riverside CC' })
  const theirs = await createMatch({ inDays: 9, teamId: other.id, opponent: 'Hillcrest CC' })
  const played = await createMatch({ teamId: mine.id, opponent: 'Hillcrest CC' })
  const ids = await squadIds()
  const s = await ScriptedScorer.start(played.id, [ids.Pat, ids.Alex], ['Opp One', 'Opp Two'])
  await s.startInnings(1)
  await s.ball({ runs_off_bat: 6, is_boundary_six: true })
  await s.endInnings()
  await s.startInnings(2)
  await s.ball()
  await s.endInnings()
  await s.complete()

  // Menu → Teams → the team.
  await page.goto('/teams')
  await page.getByRole('link', { name: mine.name }).click()
  await expect(page.getByRole('heading', { level: 1, name: mine.name })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Next fixtures' })).toContainText('Riverside CC')
  await expect(page.getByRole('region', { name: 'Latest results' })).toContainText('Hillcrest CC')
  await expect(page.getByLabel('Season record')).toContainText('Won1')
  await expect(page.getByRole('region', { name: 'Most runs' })).toContainText('Pat Player 6 runs')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)

  // Its statistics only, then everyone's.
  await page.getByRole('link', { name: /All statistics/ }).click()
  await expect(page.getByLabel('Team', { exact: true })).toHaveValue(mine.id)
  await expect(page.getByRole('row', { name: /Pat Player/ })).toContainText('6')
  await expect(page.locator('.stats-table tbody tr')).toHaveCount(2)

  // Fixtures and results narrowed by the link, and by hand.
  await page.goto(`/fixtures?team=${mine.id}`)
  await expect(page.locator('.fixture-card')).toHaveCount(1)
  await expect(page.locator('.fixture-card')).toContainText('Riverside CC')
  await page.getByLabel('Team', { exact: true }).selectOption(other.id)
  await expect(page.locator('.fixture-card')).toHaveCount(1)
  await expect(page.locator('.fixture-card')).toContainText('Hillcrest CC')
  await page.goto(`/results?team=${mine.id}`)
  await expect(page.locator('.result-card')).toHaveCount(1)
  await page.goto('/fixtures?team=not-a-team')
  await expect(page.locator('.fixture-card').nth(1)).toBeVisible()

  // Calendar: this team's matches and nobody else's; bad and unknown ids say so.
  const ics = await page.request.get(`/api/calendar.ics?team=${mine.id}`)
  const body = await ics.text()
  expect(body).toContain(`match-${next.id}@`)
  expect(body).not.toContain(`match-${theirs.id}@`)
  expect((await page.request.get('/api/calendar.ics?team=nope')).status()).toBe(400)
  expect((await page.request.get('/api/calendar.ics?team=00000000-0000-4000-8000-000000000000')).status()).toBe(404)
  expect((await page.goto('/teams/nope'))!.status()).toBe(404)
  expect((await page.goto('/teams/00000000-0000-4000-8000-000000000000'))!.status()).toBe(404)
})
