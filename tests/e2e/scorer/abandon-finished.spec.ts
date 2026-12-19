import { test, expect } from '@playwright/test'
import { createMatch } from '../helpers/cricket'
import { serviceDb } from '../helpers/db'
import { ball, openScorer, setUpTwoASide } from '../helpers/scorer-ui'

/** B6: abandoning in the scorer shows the finished screen marked "Abandoned · {reason}", not the match list. */
test('abandoning shows the finished screen with the reason', async ({ page }) => {
  const match = await createMatch({ xiSize: 2 })
  await openScorer(page, match.id)
  await setUpTwoASide(page, ['Pat Player', 'Alex Adams'], ['Opp One', 'Opp Two'], 'Opp Two')
  await ball(page, '1', '1/0', '0.1')

  await page.getByRole('button', { name: /^More/ }).click()
  await page.getByRole('button', { name: /^Abandon match…/ }).click()
  const dialog = page.getByRole('dialog', { name: 'Abandon match' })
  await dialog.getByRole('button', { name: 'Bad light' }).click()
  await dialog.getByRole('button', { name: 'Abandon match' }).click()

  await expect(page.getByRole('heading', { level: 1, name: 'Match abandoned' })).toBeVisible()
  await expect(page).toHaveURL(new RegExp(`/admin/matches/${match.id}/score`))
  await expect(page.getByTestId('finished-result')).toHaveText('Abandoned · Bad light')
  await expect(page.getByRole('region', { name: 'Result' }).getByText('Abandoned', { exact: true })).toBeVisible()
  const { data } = await serviceDb().from('matches').select('status').eq('id', match.id).single()
  expect(data!.status).toBe('abandoned')
})
