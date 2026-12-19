import { test, expect } from '@playwright/test'
import { createMatch } from '../helpers/cricket'
import { serviceDb } from '../helpers/db'
import { openScorer, pickOurs, setUpTwoASide } from '../helpers/scorer-ui'

/**
 * twelfth_man: on the team screen the scorer ticks one more than the XI and names them 12th man. The match starts with
 * the 12th man saved as a substitute (no batting position), not counted in the XI and not offered as an opener.
 */
test('a 12th man is named on the team screen and saved as a substitute', async ({ page }) => {
  const match = await createMatch({ xiSize: 2 })
  await openScorer(page, match.id)
  await setUpTwoASide(page, ['Pat Player', 'Alex Adams'], ['Opp One', 'Opp Two'], 'Opp Two', async (step) => {
    if (step !== 'teams (ours)') return
    await pickOurs(page, ['Sam Baker'])
    await expect(page.getByRole('dialog', { name: / XI$/ }).getByText(/^Still to do: pick the 12th man or untick 1/)).toBeVisible()
    await page.getByRole('combobox', { name: / 12th man$/ }).selectOption({ label: 'Sam Baker' })
    await expect(page.getByRole('button', { name: 'Done · 2 players' })).toBeVisible()
  })

  const { data } = await serviceDb().from('match_players')
    .select('batting_order, is_substitute, players(first_name)').eq('match_id', match.id).eq('is_substitute', true)
  expect(data).toEqual([{ batting_order: null, is_substitute: true, players: { first_name: 'Sam' } }])
})
