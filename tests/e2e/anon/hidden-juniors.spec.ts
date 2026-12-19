import { test, expect, type Page } from '@playwright/test'
import { serviceDb, signInAs, tag } from '../helpers/db'
import { ScriptedScorer, createJuniorCompetition, createMatch, squadIds } from '../helpers/cricket'
import { authFile } from '../helpers/personas'
import { createTeam } from '@/lib/db/club'
import { announceSelection, saveSelection } from '@/lib/db/availability'

/**
 * hidden_juniors_not_rendered_for_anon (Review Focus 5): with club_settings.junior_display = 'hidden', a junior who
 * batted in a completed match and is in an announced selection is not named on the scorecard, squad, stats, player
 * or selection pages. Baseline ('first_name_initial'): first name + initial only, never the surname.
 */
test.describe.configure({ mode: 'serial' })

let original = 'first_name_initial'
let ids: Record<string, string> = {}
let scoredMatchId = ''
let selectionMatchId = ''
let juniorTeamId = ''

async function setJuniorDisplay(value: string) {
  const { error } = await serviceDb().from('club_settings').update({ junior_display: value }).not('id', 'is', null)
  if (error) throw error
}

test.beforeAll(async () => {
  const { data, error } = await serviceDb().from('club_settings').select('junior_display').single()
  if (error) throw error
  original = data.junior_display
  ids = await squadIds()

  // Completed match where junior Jamie (Lewis) opens the batting and hits a four.
  const played = await createMatch({ xiSize: 2, overs: 1, inDays: -1 })
  scoredMatchId = played.id
  const s = await ScriptedScorer.start(played.id, [ids.Jamie, ids.Alex], ['Hillcrest A', 'Hillcrest B'])
  await s.startInnings(1)
  await s.ball({ runs_off_bat: 4, is_boundary_four: true })
  await s.ball()
  await s.endInnings()
  await s.startInnings(2)
  await s.ball()
  await s.endInnings()
  await s.complete()

  // Upcoming junior match with an announced selection of Jamie (the guardian persona's dependant) and Kai (Moyo).
  const juniorComp = await createJuniorCompetition(`E2E Juniors ${tag()}`)
  const upcoming = await createMatch({ xiSize: 2, inDays: 9, competitionId: juniorComp })
  selectionMatchId = upcoming.id
  const coach = await signInAs('coach')
  await saveSelection(coach, upcoming.id, [{ player_id: ids.Jamie, position: 1 }, { player_id: ids.Kai, position: 2 }])
  await announceSelection(coach, upcoming.id)

  // A junior team with a played match, so its page and the statistics have a list of children to show or not.
  juniorTeamId = (await createTeam(await signInAs('admin'), { name: `Cubs ${tag()}`, short_name: null, category: 'junior', age_group: null, is_active: true })).id
  const cubs = await createMatch({ xiSize: 2, overs: 1, inDays: -1, teamId: juniorTeamId })
  const c = await ScriptedScorer.start(cubs.id, [ids.Jamie, ids.Kai], ['Hillcrest A', 'Hillcrest B'])
  await c.startInnings(1)
  await c.ball({ runs_off_bat: 4, is_boundary_four: true })
  await c.endInnings()
  await c.startInnings(2)
  await c.ball()
  await c.endInnings()
  await c.complete()
})

test.afterAll(async () => {
  await setJuniorDisplay(original)
})

const publicPages = () => [`/matches/${scoredMatchId}?tab=scorecard`, `/matches/${scoredMatchId}`, `/matches/${scoredMatchId}?tab=analysis`, '/players', '/stats', '/stats?view=records']

async function expectLoaded(page: Page, path: string) {
  const res = await page.goto(path)
  expect(res?.status()).toBe(200)
  await page.waitForLoadState('networkidle')
}

test('first_name_initial: juniors shown as first name + initial, never the surname', async ({ page }) => {
  await setJuniorDisplay('first_name_initial')
  await expectLoaded(page, `/matches/${scoredMatchId}?tab=scorecard`)
  await expect(page.locator('body')).toContainText('Jamie L.')
  await expectLoaded(page, '/players')
  await expect(page.locator('body')).toContainText('Kai M.')
  for (const path of publicPages()) {
    await expectLoaded(page, path)
    await expect(page.locator('body'), path).not.toContainText(/Lewis|Moyo/)
  }
})

test('hidden: no junior name on scorecard, live scorecard, squad, stats, records or player pages', async ({ page }) => {
  await setJuniorDisplay('hidden')
  await expectLoaded(page, `/matches/${scoredMatchId}?tab=scorecard`)
  await expect(page.locator('body')).toContainText('Alex') // the scorecard rendered
  for (const path of publicPages()) {
    await expectLoaded(page, path)
    await expect(page.locator('body'), path).not.toContainText(/Jamie|Kai|Lewis|Moyo/)
  }
  for (const id of [ids.Jamie, ids.Kai]) {
    for (const path of [`/players/${id}`]) {
      await page.goto(path)
      await page.waitForLoadState('networkidle')
      await expect(page.locator('body'), path).not.toContainText(/Jamie|Kai|Lewis|Moyo/)
    }
  }
})

test('a junior team lists its players only with protection off', async ({ page }) => {
  const leaders = page.getByRole('region', { name: 'Most runs' })
  await setJuniorDisplay('full')
  await expectLoaded(page, `/teams/${juniorTeamId}`)
  await expect(leaders).toContainText('Jamie Lewis')
  await expectLoaded(page, `/stats?team=${juniorTeamId}`)
  await expect(page.getByRole('combobox', { name: 'Team' })).toHaveValue(juniorTeamId)
  await expect(page.getByRole('region', { name: 'Most runs' })).toContainText('Jamie Lewis')
  for (const level of ['first_name_initial', 'hidden']) {
    await setJuniorDisplay(level)
    await expectLoaded(page, `/teams/${juniorTeamId}`)
    await expect(page.getByRole('link', { name: 'Junior statistics →' })).toBeVisible()
    await expect(page.locator('body'), level).not.toContainText(/Jamie|Kai/)
    await expectLoaded(page, '/stats?category=junior')
    await expect(page.getByRole('combobox', { name: 'Team' })).toHaveCount(0)
  }
})

test('hidden: the public team sheet counts the children without naming them', async ({ page }) => {
  await setJuniorDisplay('hidden')
  await expectLoaded(page, `/matches/${selectionMatchId}`)
  await expect(page.getByTestId('announced-xi').getByRole('listitem')).toHaveText(['Junior player', 'Junior player'])
})

test('hidden: announced selection does not name another junior to a member (guardian of Jamie)', async ({ browser }) => {
  await setJuniorDisplay('hidden')
  const ctx = await browser.newContext({ storageState: authFile('guardian') })
  const page = await ctx.newPage()
  await expectLoaded(page, `/selection/${selectionMatchId}`)
  await expect(page.locator('body')).toContainText('Team Selection')
  await expect(page.locator('.team-list')).toContainText('Jamie') // the guardian's own dependant
  await expect(page.locator('body')).not.toContainText(/Kai|Moyo/)
  await ctx.close()
})
