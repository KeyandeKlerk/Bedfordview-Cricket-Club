import { test, expect } from '@playwright/test'
import { createMatch } from '../helpers/cricket'
import { ANON_STATE } from '../helpers/personas'
import { ball, openScorer, setUpTwoASide, choosePlayer, pickOpeningBowler } from '../helpers/scorer-ui'

/**
 * scorer_full_match: the scorer sets up a fresh 2-a-side, 1-over fixture (XIs, captain/keeper, toss, openers),
 * scores innings 1, ends it, sets up innings 2 against the server's target, chases it down and completes the
 * match. An anonymous viewer's /matches/[id] scorecard follows along (Realtime/poll), and its Scorecard tab shows
 * the result.
 */
test('setup → balls → end innings → chase → complete; public scorecard follows', async ({ page, browser }) => {
  const match = await createMatch({ xiSize: 2, overs: 1 })

  const viewerCtx = await browser.newContext({ storageState: ANON_STATE })
  const viewer = await viewerCtx.newPage()
  await viewer.goto(`/matches/${match.id}`)

  await openScorer(page, match.id)
  await setUpTwoASide(page, ['Pat Player', 'Alex Adams'], ['Opp One', 'Opp Two'], 'Opp Two')

  // Innings 1: 4 · 6 1 · · → 11/0 off the over.
  await ball(page, '4', '4/0', '0.1')
  await ball(page, '0', '4/0', '0.2')
  await ball(page, '6', '10/0', '0.3')
  await ball(page, '1', '11/0', '0.4')
  await ball(page, '0', '11/0', '0.5')
  await ball(page, '0', '11/0', '1.0')

  // The public scorecard picks the balls up without a reload.
  await expect(viewer.locator('body')).toContainText('11/0', { timeout: 30_000 })
  await expect(viewer.locator('body')).toContainText('Pat Player')

  await expect(page.getByRole('heading', { name: 'Innings Over?' })).toBeVisible()
  await page.getByRole('button', { name: 'End innings', exact: true }).click()

  // Innings break: the innings summary and the server's chase target (11 + 1), then openers + bowler for innings 2.
  await expect(page.getByText(/need 12 to win/)).toBeVisible()
  await expect(page.getByRole('region', { name: / innings$/ })).toContainText('11/0')
  await page.getByRole('button', { name: /^Start .*'s innings$/ }).click()
  await expect(page.getByRole('button', { name: 'On strike Opp One' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Non-striker Opp Two' })).toBeVisible()
  await pickOpeningBowler(page, 'Alex Adams')
  await page.getByRole('button', { name: 'Start scoring' }).click()
  const header = page.getByTestId('score-header')
  await expect(header).toContainText('0/0')

  // Chase: 6, 6 → 12/0 reaches the target.
  await ball(page, '6', '6/0', '0.1')
  await ball(page, '6', '12/0', '0.2')
  await expect(viewer.locator('body')).toContainText('12/0', { timeout: 30_000 })

  // Target reached → "Review result" closes innings 2; the review shows the provisional result; Finish publishes it.
  await expect(page.getByRole('heading', { name: 'Match Over?' })).toBeVisible()
  await expect(page.locator('body')).toContainText('Target of 12 reached')
  await page.getByRole('button', { name: 'Review result' }).click()
  const review = page.getByRole('region', { name: 'Result' })
  await expect(review).toContainText('won by 1 wicket') // two-a-side: one wicket in hand
  await expect(review).toContainText('12/0 (0.2 ov) · target 12')
  await page.getByRole('button', { name: 'Finish match and publish result' }).click()
  await expect(page.getByRole('heading', { name: 'Match finished' })).toBeVisible()
  // The finished screen: the badge from the structured result (the opposition won), both totals, Share and Done.
  const result = page.getByRole('region', { name: 'Result' })
  await expect(result.getByText('Lost', { exact: true })).toBeVisible()
  await expect(page.getByTestId('finished-result')).toContainText('won by 1 wicket')
  await expect(result).toContainText('11/0')
  await expect(result).toContainText('12/0')
  await expect(page.getByRole('link', { name: 'Share result' })).toHaveAttribute('href', /wa\.me/)
  await expect(page.getByRole('link', { name: 'Done' })).toHaveAttribute('href', '/admin/matches')

  await page.goto(`/matches/${match.id}?tab=scorecard`)
  await expect(page.locator('body')).toContainText(/won/i)
  await expect(page.locator('body')).toContainText('Pat Player')
  await expect(page.locator('body')).toContainText('Opp One')
  await viewerCtx.close()
})
