import { test, expect } from '@playwright/test'
import { serviceDb, tag } from '../helpers/db'
import { ANON_STATE, authFile } from '../helpers/personas'

/** Roadmap 3.2: one Saturday, several teams, two opponents, saved together (as a coach, on a small phone). */
test.use({ storageState: authFile('coach'), viewport: { width: 320, height: 640 } })

const name = tag()
const teams = [`Day A ${name}`, `Day B ${name}`, `Day C ${name}`]
const rivals = [`Day High ${name}`, `Day College ${name}`]
let teamIds: string[] = [], opponentIds: string[] = []

test.beforeAll(async () => {
  const db = serviceDb()
  const t = await db.from('teams').insert(teams.map((n) => ({ name: n, category: 'senior' as const }))).select('id')
  const o = await db.from('opponents').insert(rivals.map((n) => ({ canonical_name: n }))).select('id')
  if (t.error ?? o.error) throw t.error ?? o.error
  teamIds = t.data!.map((x) => x.id); opponentIds = o.data!.map((x) => x.id)
})
test.afterAll(async () => {
  const db = serviceDb()
  await db.from('matches').delete().in('team_id', teamIds)
  await db.from('teams').delete().in('id', teamIds)
  await db.from('opponents').delete().in('id', opponentIds)
})

test('a coach adds a day for three teams and visitors see it', async ({ page, browser }) => {
  await page.goto('/admin/matches')
  await page.getByRole('link', { name: 'Fixture day' }).click()
  const top = page.getByRole('region', { name: 'For every team' })
  const day = new Date(Date.now() + 20 * 86400_000).toISOString().slice(0, 10)
  await top.getByLabel('Date *').fill(day)
  await top.getByLabel('Start time').fill('09:00')
  await top.getByLabel('Opponent').selectOption({ label: rivals[0] })
  for (const t of teams) {
    const row = page.getByRole('region', { name: t })
    await row.getByRole('checkbox').check()
    await row.getByLabel('Competition *').selectOption({ label: 'Friendly (20 ov)' })
  }
  await page.getByRole('region', { name: teams[2] }).getByLabel('Opponent *').selectOption({ label: rivals[1] })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no sideways scroll').toBe(true)
  await page.getByRole('button', { name: 'Add 3 fixtures' }).click()
  await expect(page).toHaveURL(/\/admin\/matches$/)

  const { data } = await serviceDb().from('matches').select('team_id, opponent_id, competition_id').in('team_id', teamIds)
  expect(data!.map((m) => [teamIds.indexOf(m.team_id!), opponentIds.indexOf(m.opponent_id!), m.competition_id]).sort()).toEqual([[0, 0, null], [1, 0, null], [2, 1, null]])

  const anon = await browser.newContext({ storageState: ANON_STATE })
  const visitor = await anon.newPage()
  await visitor.goto(`/matches?view=upcoming&team=${teamIds[2]}`)
  await expect(visitor.locator('body')).toContainText(rivals[1])
  await anon.close()

  // Opening the same day again warns about the teams that now play.
  await page.goto('/admin/matches/day')
  await page.getByLabel('Date *').fill(day)
  await expect(page.getByRole('region', { name: teams[0] })).toContainText(`Already plays ${rivals[0]} on this day.`)
})
