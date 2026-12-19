import { test, expect } from '@playwright/test'
import { createMatch, ScriptedScorer, squadIds } from '../helpers/cricket'
import { serviceDb } from '../helpers/db'
import { ANON_STATE, authFile } from '../helpers/personas'
import type { Json } from '@/lib/database.types'

/** Roadmap 1.4: a club without scoring enters results by hand; a club without matches is a shop and a news page. */
test.describe.configure({ mode: 'serial' })

const REST = { professional_scoring: false, analytics: false, shop: true, memberships: true, juniors: true, media: true }
let original: NonNullable<Json> = {}
const setFeatures = async (features: NonNullable<Json>) => {
  const { error } = await serviceDb().from('club_entitlements').update({ features }).not('id', 'is', null)
  if (error) throw error
}

test.beforeAll(async () => {
  const { data, error } = await serviceDb().from('club_entitlements').select('features').single()
  if (error) throw error
  original = data.features ?? {}
})
test.afterAll(async () => { await setFeatures(original) })

test('scoring off: a coach enters a result by hand and visitors see it', async ({ browser }) => {
  const match = await createMatch({ opponent: 'Riverside CC', inDays: -0.1 })
  await setFeatures({ ...REST, matches: true, scoring: false, team_management: true })
  const coachCtx = await browser.newContext({ storageState: authFile('coach') })
  const coach = await coachCtx.newPage()
  await coach.goto('/admin/matches')
  const card = coach.locator('.am-match-card', { has: coach.locator(`a[href="/matches/${match.id}"]`) })
  await expect(card.getByRole('link', { name: 'Score', exact: true })).toHaveCount(0)
  await card.getByRole('button', { name: 'Enter result' }).click()
  const form = coach.getByRole('dialog', { name: 'Result against Riverside CC' })
  await form.getByLabel('Result').selectOption('win')
  await form.getByLabel('Won by (optional)').fill('4')
  await form.getByLabel('Runs or wickets').selectOption('wickets')
  await form.getByLabel(/^(?!Riverside).* score \(optional\)/).fill('151/6 (19.2)')
  await form.getByLabel('Riverside CC score (optional)').fill('150/8 (20)')
  await form.getByRole('button', { name: 'Save result' }).click()
  await expect(form).toHaveCount(0)
  await expect(card).toContainText('won by 4 wickets')
  await expect(card.getByRole('button', { name: 'Correct result' })).toBeVisible()
  await coachCtx.close()

  const ctx = await browser.newContext({ storageState: ANON_STATE })
  const page = await ctx.newPage()
  await page.goto(`/matches/${match.id}`) // the link in calendars and messages
  await expect(page.getByRole('tab')).toHaveCount(0) // no scorecard without scoring: the result only
  await expect(page.getByTestId('match-result')).toContainText('won by 4 wickets')
  await expect(page.getByTestId('match-title')).toContainText('151/6 (19.2)')
  await expect(page.getByTestId('match-title')).toContainText('150/8 (20)')
  expect((await page.request.get(`/matches/${match.id}/opengraph-image`)).status()).toBe(200)
  for (const path of ['/stats', '/stats?view=records']) expect((await page.goto(path))!.status(), path).toBe(404)
  for (const path of ['/matches', '/matches?view=results', '/club/teams', '/players']) {
    expect((await page.goto(path))!.status(), path).toBe(200)
    await expect(page.locator('a[href^="/stats"]')).toHaveCount(0)
  }
  await ctx.close()

  // With scoring back on, the same match still shows its result rather than an empty scorecard.
  await setFeatures({ ...REST, matches: true, scoring: true, team_management: true })
  const again = await browser.newContext({ storageState: ANON_STATE })
  const p = await again.newPage()
  await p.goto(`/matches/${match.id}`)
  await expect(p.getByTestId('match-title')).toContainText('151/6 (19.2)')
  await expect(p.getByText('0/0')).toHaveCount(0)
  await again.close()
})

test('scoring switched off during a match: the scorer can still open it, and no new one', async ({ browser }) => {
  const [live, next] = [await createMatch({ xiSize: 2 }), await createMatch({ xiSize: 2, inDays: 3 })]
  const ids = await squadIds()
  const s = await ScriptedScorer.start(live.id, Object.values(ids).slice(0, 2), ['O One', 'O Two'])
  await setFeatures({ ...REST, matches: true, scoring: false, team_management: false })
  const ctx = await browser.newContext({ storageState: authFile('scorer') })
  const page = await ctx.newPage()
  await page.goto(`/admin/matches/${live.id}/score`)
  await expect(page.getByTestId('feature-off-scoring')).toHaveCount(0)
  await expect(page.getByTestId('lock-banner')).toBeVisible() // the other session is still scoring it
  await page.goto(`/admin/matches/${next.id}/score`)
  await expect(page.getByTestId('feature-off-scoring')).toBeVisible()
  await ctx.close()
  const { error } = await s.db.rpc('abandon_match', { match_id: live.id, reason: 'test over' })
  expect(error).toBeNull()
})

test('matches off: a shop and news site, with no cricket links or empty figures', async ({ browser }) => {
  await setFeatures({ ...REST, matches: false, scoring: false, team_management: false })
  const ctx = await browser.newContext({ storageState: ANON_STATE })
  const page = await ctx.newPage()
  await page.goto('/')
  await expect(page.getByRole('link', { name: 'Visit the shop' })).toBeVisible()
  await expect(page.getByText('This season')).toHaveCount(0)
  for (const p of ['/matches', '/club/teams', '/players', '/stats']) {
    await expect(page.locator(`a[href^="${p}"]`), p).toHaveCount(0)
  }
  for (const p of ['/matches', '/club/teams', '/players', '/stats']) expect((await page.goto(p))!.status(), p).toBe(404)
  expect((await page.request.get('/api/calendar.ics')).status()).toBe(404)
  await ctx.close()

  const adminCtx = await browser.newContext({ storageState: authFile('admin') })
  const admin = await adminCtx.newPage()
  await admin.goto('/admin')
  const nav = admin.getByRole('navigation', { name: 'Admin sections' })
  await expect(nav.getByRole('link', { name: 'Products' })).toBeVisible()
  for (const name of ['Seasons', 'Teams', 'Competitions', 'Grounds', 'Opponents', 'Fixtures and results']) await expect(nav.getByRole('link', { name, exact: true })).toHaveCount(0)
  for (const p of ['seasons', 'teams', 'competitions', 'grounds', 'opponents', 'matches', 'matches/new']) {
    await admin.goto(`/admin/${p}`)
    await expect(admin.getByTestId('feature-off-matches'), p).toBeVisible()
  }
  await admin.goto('/admin/setup')
  await expect(admin.getByText('Invite your helpers')).toBeVisible()
  await expect(admin.getByText('Create a season')).toHaveCount(0)
  await adminCtx.close()

  const memberCtx = await browser.newContext({ storageState: authFile('player') })
  const member = await memberCtx.newPage()
  await member.goto('/dashboard')
  await expect(member.getByRole('heading', { level: 1, name: 'My club' })).toBeVisible()
  await expect(member.getByText('Upcoming Fixtures')).toHaveCount(0)
  await expect(member.locator('main a[href^="/matches"], main a[href^="/results"], main a[href^="/stats"]')).toHaveCount(0)
  await memberCtx.close()
})
