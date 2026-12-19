import { test, expect, type Page } from '@playwright/test'
import { anonDb } from '../helpers/db'
import { createMatch } from '../helpers/cricket'
import { authFile } from '../helpers/personas'
import { ball, openScorer, setUpTwoASide, tap } from '../helpers/scorer-ui'
import { getInningsStates } from '@/lib/db/cricket'

/**
 * scorer_lock_takeover (Review Focus 3): two browsers on one match. The scorer (A) holds the lock; the admin (B)
 * sees the match read-only. A hands scoring over, B accepts and scores. A — still showing the scoring screen —
 * taps a run: the write is refused (NOT_LOCK_HOLDER), A drops to read-only with the takeover message, its queue
 * stops (no repeated record_ball calls while time passes) and the refused ball never reaches the scorecard.
 */
function countRecordBall(page: Page) {
  const counter = { n: 0 }
  page.on('request', (r) => { if (r.url().includes('/rpc/record_ball')) counter.n++ })
  return counter
}

test('handover to another scorer; the old holder goes read-only without retry loops', async ({ page, browser }) => {
  const match = await createMatch({ xiSize: 2, overs: 2 })

  // A: the scorer persona takes the lock and scores one ball.
  await openScorer(page, match.id)
  await setUpTwoASide(page, ['Pat Player', 'Alex Adams'], ['Opp One', 'Opp Two'], 'Opp Two')
  await ball(page, '1', '1/0', '0.1')

  // B: the admin opens the same match → read-only.
  const bCtx = await browser.newContext({ storageState: authFile('admin') })
  const b = await bCtx.newPage()
  await openScorer(b, match.id)
  await expect(b.getByTestId('lock-banner')).toContainText('is scoring this match. You are viewing it read-only.')
  await expect(b.getByRole('button', { name: '4 Four', exact: true })).toBeDisabled()

  // A offers the handover to the admin.
  await tap(page, 'More…')
  await page.getByRole('button', { name: 'Hand scoring to someone else' }).click()
  // list_scorers labels a scorer without a player profile "Scorer (<email local part>)" (the admin here; the modal omits yourself).
  await page.getByRole('button', { name: 'Scorer (admin)', exact: true }).click()
  await page.getByRole('button', { name: 'Hand Over', exact: true }).click()

  // B's handover poll (10s, simulated) shows Accept; B takes the lock and scores.
  await expect(async () => {
    await b.clock.fastForward(10_000)
    await expect(b.getByRole('button', { name: 'Accept handover' })).toBeVisible({ timeout: 1_000 })
  }).toPass({ timeout: 30_000 })
  await b.getByRole('button', { name: 'Accept handover' }).click()
  await expect(b.getByTestId('lock-banner')).toHaveCount(0)
  await ball(b, '4', '5/0', '0.2')

  // A still shows the scoring screen; its next tap is refused and it goes read-only.
  const aCalls = countRecordBall(page)
  await tap(page, '2')
  await expect(page.getByTestId('lock-banner')).toContainText('Another scorer has taken over scoring for this match.')
  await expect(page.getByRole('button', { name: '2 Two', exact: true })).toBeDisabled()
  const afterLoss = aCalls.n
  expect(afterLoss).toBeGreaterThanOrEqual(1) // the tap really reached the server and was refused
  expect(afterLoss).toBeLessThanOrEqual(2) // ...plus at most one replay after a failed revive

  // Time passes on A (heartbeats, flush triggers) while B keeps scoring: A sends no more balls.
  await page.clock.fastForward(120_000)
  await ball(b, '0', '5/0', '0.3')
  await page.clock.fastForward(60_000)
  await expect(page.getByTestId('lock-banner')).toBeVisible()
  expect(aCalls.n).toBe(afterLoss)

  // Server truth: only A's first ball and B's balls count (A's refused 2 never landed).
  await expect.poll(async () => (await getInningsStates(anonDb(), match.id))[0]?.total_runs).toBe(5)
  await bCtx.close()
})
