import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { createTeam, listTeams } from '@/lib/db/club'
import { getMatch, listFixtures } from '@/lib/db/cricket'
import { ScriptedScorer, squadIds } from '../helpers/cricket'
import { anonDb, signInAs } from '../helpers/db'
import { ANON_STATE, authFile } from '../helpers/personas'

/**
 * Teams (roadmap 2.1): an admin tidies up the teams; a coach makes a friendly for one of them, which is scored and shown
 * like any other match, on the junior or senior side the team belongs to.
 */
test('a friendly for a new team: created, scored, shown to visitors, then its team merged', async ({ page, browser }) => {
  const tag = randomUUID().slice(0, 6)
  const admin = await signInAs('admin')
  const keep = await createTeam(admin, { name: `Keep ${tag}`, short_name: null, category: 'senior', age_group: null, is_active: true })

  // Admin adds the team.
  await page.goto('/admin/teams')
  await page.getByRole('button', { name: '+ Add team' }).click()
  await page.getByLabel('Team name *').fill(`Sunday ${tag}`)
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('button', { name: `Edit Sunday ${tag}` })).toBeVisible()
  // On a phone every action is on screen, without scrolling sideways.
  await page.setViewportSize({ width: 375, height: 700 })
  const box = (await page.getByRole('button', { name: `Merge Sunday ${tag}` }).boundingBox())!
  expect(box.x + box.width).toBeLessThanOrEqual(375)
  await page.setViewportSize({ width: 1280, height: 800 })

  // Coach makes a friendly for it.
  const coachCtx = await browser.newContext({ storageState: authFile('coach') })
  const coach = await coachCtx.newPage()
  await coach.goto('/admin/matches/new')
  const team = (await listTeams(admin)).find((t) => t.name === `Sunday ${tag}`)!
  await expect(coach.getByLabel('Team *').locator(`option[value="${team.id}"]`)).toBeAttached()
  await coach.getByLabel('Team *').selectOption(team.id)
  await coach.getByLabel('Competition *').selectOption('friendly')
  await coach.getByLabel('Overs per innings').fill('2')
  await coach.getByLabel('Players per side').fill('2')
  await coach.getByLabel('Opponent *').selectOption({ label: 'Hillcrest CC' })
  const when = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 16)
  await coach.getByLabel('Match Date & Time *').fill(when)
  await coach.getByRole('button', { name: 'Create Match' }).click()
  await coach.waitForURL('**/admin/matches')
  await expect(coach.getByText('Friendly').first()).toBeVisible()
  await coachCtx.close()

  const match = (await listFixtures(anonDb())).find((m) => m.team.id === team.id)!
  expect(match.competition).toBeNull()

  // Visitors see it, under Senior and not under Junior.
  const anonCtx = await browser.newContext({ storageState: ANON_STATE })
  const visitor = await anonCtx.newPage()
  await visitor.goto('/matches?view=upcoming&category=senior')
  const card = visitor.getByText(`Sunday ${tag} · Friendly`)
  await expect(card).toBeVisible()
  await visitor.goto('/matches?view=upcoming&category=junior')
  await expect(visitor.getByRole('radio', { name: /^Upcoming/ })).toBeVisible()
  await expect(card).toHaveCount(0)
  const ics = await visitor.request.get('/api/calendar.ics?category=senior')
  expect(await ics.text()).toContain(`match-${match.id}@`)

  // It is scored like any other match.
  const ids = await squadIds()
  const s = await ScriptedScorer.start(match.id, [ids.Pat, ids.Alex], ['Opp One', 'Opp Two'])
  await s.startInnings(1)
  await s.ball({ runs_off_bat: 4, is_boundary_four: true })
  await visitor.goto('/matches')
  await expect(visitor.getByTestId('live-matches').getByRole('link', { name: new RegExp(`Sunday ${tag} · Friendly`) })).toBeVisible()
  await s.endInnings()
  await s.startInnings(2)
  await s.ball()
  await s.endInnings()
  await s.complete()
  await visitor.goto(`/results/${match.id}`)
  await expect(visitor.getByText(/Friendly/).first()).toBeVisible()
  await anonCtx.close()

  // Admin merges the team away; the match moves with its score.
  await page.reload()
  await page.getByRole('button', { name: `Merge Sunday ${tag}` }).click()
  await page.getByLabel(`Merge Sunday ${tag} into`).selectOption(keep.id)
  await page.getByRole('button', { name: 'Merge', exact: true }).click()
  await expect(page.getByRole('alertdialog')).toContainText('1 match')
  await page.getByRole('button', { name: 'Merge teams' }).click()
  await expect(page.getByRole('button', { name: `Edit Sunday ${tag}` })).toHaveCount(0)
  const moved = await getMatch(anonDb(), match.id)
  expect(moved.team.id).toBe(keep.id)
  expect(moved.status).toBe('completed')
  expect(moved.result_text).toBeTruthy()
})
