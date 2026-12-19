import { randomUUID } from 'node:crypto'
import { test, expect } from '@playwright/test'
import { anonDb, signInAs } from '../helpers/db'
import { createMatch } from '../helpers/cricket'
import { openScorer, setUpTwoASide } from '../helpers/scorer-ui'
import { createCompetition, listSeasons } from '@/lib/db/club'
import { getMatch } from '@/lib/db/cricket'

/**
 * free_hit_condition: free hit after a no-ball is a playing condition. A competition that plays without free hits
 * passes that to its fixtures (the new-fixture form pre-fills it; a fixture created without the flag gets it from the
 * database), and the scorer sees it at the toss and may change it before the first ball.
 */
test('competition without free hits → fixture → scorer turns it back on at the toss', async ({ page }) => {
  const admin = await signInAs('admin') // competitions are admin-only
  const [season] = await listSeasons(admin)
  const comp = await createCompetition(admin, {
    name: `No Free Hit ${randomUUID().slice(0, 8)}`, season_id: season.id, xi_size: 2, overs_per_innings: 2,
    match_format: 't20', free_hit_on_no_ball: false,
  })

  // The new-fixture form follows the competition.
  await page.goto('/admin/matches/new')
  const freeHitBox = page.getByRole('checkbox', { name: 'Free hit after no-ball' })
  await expect(freeHitBox).toBeChecked()
  const select = page.getByLabel('Competition *')
  await expect(select.locator(`option[value="${comp.id}"]`)).toBeAttached()
  await select.selectOption(comp.id)
  await expect(freeHitBox).not.toBeChecked()

  // A fixture created without the flag takes the competition's.
  const match = await createMatch({ competitionId: comp.id })
  expect(match.free_hit_on_no_ball).toBe(false)

  // The scorer sees it on "Ready to score?" and turns it on for this match.
  await openScorer(page, match.id)
  await setUpTwoASide(page, ['Pat Player', 'Alex Adams'], ['Opp One', 'Opp Two'], 'Opp Two', async (step) => {
    if (step !== 'toss') return
    await expect(page.getByText('2 overs · free hit off')).toBeVisible()
    await page.getByRole('button', { name: 'Change the rules' }).click()
    const box = page.getByRole('checkbox', { name: 'Free hit after a no-ball' })
    await expect(box).not.toBeChecked()
    await box.check()
  })
  await expect.poll(async () => (await getMatch(anonDb(), match.id)).free_hit_on_no_ball).toBe(true)
})
