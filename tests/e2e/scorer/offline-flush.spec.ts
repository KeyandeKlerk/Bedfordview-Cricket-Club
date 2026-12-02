import { test, expect } from '@playwright/test'
import { anonDb } from '../helpers/db'
import { createMatch } from '../helpers/cricket'
import { ball, openScorer, setUpTwoASide } from '../helpers/scorer-ui'
import { getInningsStates } from '@/lib/db/cricket'

/**
 * scorer_offline_flush: with the browser offline, taps are recorded locally (IndexedDB queue) and the header keeps
 * scoring; the sync chip counts the unsynced balls. Back online, the queue flushes in order, the chip clears, the
 * server holds every ball and a reload shows the same score.
 */
test('offline balls queue locally and sync when back online', async ({ page, context }) => {
  const match = await createMatch({ xiSize: 2, overs: 2 })
  await openScorer(page, match.id)
  await setUpTwoASide(page, ['Pat Player', 'Alex Adams'], ['Opp One', 'Opp Two'], 'Opp Two')
  await ball(page, '1', '1/0', '0.1')
  // The header updates optimistically; let the first ball reach the server before cutting the connection.
  await expect.poll(async () => (await getInningsStates(anonDb(), match.id))[0]?.total_runs, { timeout: 15_000 }).toBe(1)
  await expect(page.getByTestId('sync-chip')).toHaveCount(0)

  await context.setOffline(true)
  await ball(page, '4', '5/0', '0.2')
  await ball(page, '2', '7/0', '0.3')
  await ball(page, '6', '13/0', '0.4')
  await expect(page.getByTestId('sync-chip')).toContainText('3 unsynced')
  // Nothing reached the server while offline.
  expect((await getInningsStates(anonDb(), match.id))[0]?.total_runs).toBe(1)

  await context.setOffline(false)
  await expect(page.getByTestId('sync-chip')).toHaveCount(0, { timeout: 30_000 })
  await expect.poll(async () => (await getInningsStates(anonDb(), match.id))[0]?.total_runs, { timeout: 30_000 }).toBe(13)
  await expect.poll(async () => (await getInningsStates(anonDb(), match.id))[0]?.legal_balls).toBe(4)

  await page.reload()
  await expect(page.getByTestId('score-header')).toContainText('13/0')
  await expect(page.getByTestId('score-header')).toContainText('0.4 ov')
})
