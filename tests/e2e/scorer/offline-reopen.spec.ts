import { test, expect } from '@playwright/test'
import { anonDb } from '../helpers/db'
import { createMatch } from '../helpers/cricket'
import { ball, openScorer, setUpTwoASide } from '../helpers/scorer-ui'
import { getInningsStates } from '@/lib/db/cricket'

/**
 * scorer_offline_reopen: the offline app shell (public/sw.js, production builds only). The scorer loads the page,
 * sets the match up and scores; the connection drops and the page is reloaded. The cached page (stored before the
 * match was even set up) opens, restores the synced balls from the device snapshot, keeps scoring into the queue,
 * and the queued ball reaches the server when the connection returns.
 */
test.skip(!process.env.CI && !process.env.E2E_PROD, 'the service worker registers in production builds only')

test('reload with no connection reopens the scorer and keeps scoring', async ({ page, context }) => {
  const match = await createMatch({ xiSize: 2, overs: 2 })

  await openScorer(page, match.id)
  // The worker is active and has stored this page (posted back once cached).
  await expect.poll(() => page.evaluate(async () => {
    const reg = await navigator.serviceWorker.getRegistration()
    if (!reg?.active) return false
    return !!(await caches.match(location.origin + location.pathname))
  }), { timeout: 30_000 }).toBe(true)

  await setUpTwoASide(page, ['Pat Player', 'Alex Adams'], ['Opp One', 'Opp Two'], 'Opp Two')
  await ball(page, '1', '1/0', '0.1')
  await ball(page, '4', '5/0', '0.2')
  await expect.poll(async () => (await getInningsStates(anonDb(), match.id))[0]?.total_runs).toBe(5)
  await expect(page.getByTestId('sync-chip')).toHaveCount(0)

  await context.setOffline(true)
  const hydration: string[] = []
  page.on('console', (m) => { if (m.type() === 'error' && /hydrat|#418|#423|#425/i.test(m.text())) hydration.push(m.text()) })
  await page.reload()
  const header = page.getByTestId('score-header')
  await expect(header).toContainText('5/0')
  await expect(header).toContainText('0.2 ov')
  await expect(page.getByTestId('offline-note')).toBeVisible()
  expect(hydration).toEqual([]) // the marker the worker adds to <head> does not upset hydration

  await ball(page, '2', '7/0', '0.3')
  await expect(page.getByTestId('sync-chip')).toContainText('1 unsynced')

  await context.setOffline(false)
  await expect.poll(async () => (await getInningsStates(anonDb(), match.id))[0]?.total_runs, { timeout: 45_000 }).toBe(7)
  await expect(page.getByTestId('sync-chip')).toHaveCount(0, { timeout: 30_000 })
  await expect(page.getByTestId('offline-note')).toHaveCount(0, { timeout: 45_000 })
})
