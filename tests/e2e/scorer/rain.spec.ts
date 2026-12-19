import { test, expect } from '@playwright/test'
import { createMatch } from '../helpers/cricket'
import { serviceDb } from '../helpers/db'
import { ball, openScorer, setUpTwoASide, tap } from '../helpers/scorer-ui'

/**
 * rain (redesign §6.9, B7): one flow from More…; shortening the first innings saves the new overs through
 * revise_innings, and "End innings now" → "Rain or bad light" opens the same flow instead of a reason label.
 */
test('rain: shorten the innings, and End innings now sends rain to the same flow', async ({ page }) => {
  const match = await createMatch({ xiSize: 2, overs: 4 })
  await openScorer(page, match.id)
  await setUpTwoASide(page, ['Pat Player', 'Alex Adams'], ['Opp One', 'Opp Two'], 'Opp Two')
  await ball(page, '1', '1/0', '0.1')

  await tap(page, 'More…')
  await page.getByRole('button', { name: 'Rain or bad light', exact: true }).click()
  const sheet = page.getByRole('dialog', { name: 'Rain or bad light' })
  await expect(sheet.getByTestId('rain-context')).toHaveText('LDCC are 1/0 after 0.1 overs')
  await sheet.getByRole('button', { name: /^Shorten the innings/ }).click()
  await page.getByRole('spinbutton', { name: 'Overs for this innings' }).fill('2')
  await page.getByRole('button', { name: 'Shorten to 2 overs' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect.poll(async () => {
    const { data } = await serviceDb().from('innings').select('total_overs_override').eq('match_id', match.id).eq('innings_number', 1).single()
    return data?.total_overs_override
  }).toBe(2)

  await tap(page, 'More…')
  await page.getByRole('button', { name: 'End innings now', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Overs reduced (D/L)' })).toHaveCount(0)
  await page.getByRole('button', { name: /^Rain or bad light/ }).click()
  await expect(page.getByRole('dialog', { name: 'Rain or bad light' })).toBeVisible()
})
