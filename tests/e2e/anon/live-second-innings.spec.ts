import { test, expect } from '@playwright/test'
import { ScriptedScorer, createMatch, squadIds } from '../helpers/cricket'
import { ANON_STATE } from '../helpers/personas'

/**
 * live_page_follows_second_innings: a match scored through the real RPCs (scorer persona, own lock session)
 * appears on /live; when innings 1 closes and innings 2 starts, /live (30s poll) and the public /matches/[id]
 * scorecard (Realtime + poll) follow the second innings and show the chase. Waits are on UI evidence only.
 */
test.describe.configure({ mode: 'serial' })

let scorer: ScriptedScorer
let matchId = ''

test.beforeAll(async () => {
  const ids = await squadIds()
  const m = await createMatch({ xiSize: 2, overs: 2, opponent: 'Riverside CC' })
  matchId = m.id
  scorer = await ScriptedScorer.start(m.id, [ids.Pat, ids.Alex], ['River One', 'River Two'])
  await scorer.startInnings(1)
  for (const r of [4, 6, 0, 1]) await scorer.ball({ runs_off_bat: r, is_boundary_four: r === 4, is_boundary_six: r === 6 })
})

test.afterAll(async () => {
  await scorer?.release()
})

test('live page and scorecard move from innings 1 to the chase', async ({ page, browser }) => {
  await page.goto('/live')
  const card = page.locator('a, div', { hasText: 'Riverside' }).filter({ hasText: '11/0' }).first()
  await expect(card).toBeVisible()

  const viewerCtx = await browser.newContext({ storageState: ANON_STATE })
  const viewer = await viewerCtx.newPage()
  await viewer.goto(`/matches/${matchId}`)
  await expect(viewer.locator('body')).toContainText('11/0')

  // Innings 1 closes; innings 2 starts and scores a six.
  await scorer.endInnings()
  await scorer.startInnings(2)
  await scorer.ball({ runs_off_bat: 6, is_boundary_six: true })

  // Public scorecard follows to the second innings (River One batting).
  await expect(viewer.locator('body')).toContainText('6/0', { timeout: 45_000 })
  await expect(viewer.locator('body')).toContainText('River One')

  // /live (30s poll) shows the chase: target 12, 6 needed.
  await expect(page.locator('body')).toContainText(/Need\s*6\s*runs/, { timeout: 45_000 })
  await expect(page.locator('body')).toContainText('target 12')
  await viewerCtx.close()
})
