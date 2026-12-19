import { test, expect, type Page } from '@playwright/test'
import { createMatch } from '../helpers/cricket'
import { serviceDb } from '../helpers/db'
import { ball, openScorer, setUpTwoASide, tap, choosePlayer } from '../helpers/scorer-ui'

/**
 * scorer_layout: the scoring screen fits every supported size with no page scroll. Every run key, Wicket, the
 * extras, Swap strike, Scorecard and More… sit inside the viewport, upright (one column, pad at the bottom) and sideways
 * (two columns). Banners never push the pad off-screen, a long name never widens the page, and rotating with a
 * pop-up open keeps it open (the layout switch is CSS-only). The scorecard opens as a full-height dialog on a phone
 * (upright or sideways) and as a tab beside the pad on a tablet sideways, without any lock or write call.
 */

/**
 * iPhones upright, SE to 17 Pro Max: the full screen (Safari's bars hidden, or the home-screen app) and the visible
 * area with Safari's bars showing (the tight case: an iPhone 15 Pro in Safari has 393×659, not 393×852).
 * Safari's bars take ~193px on Face ID iPhones and ~119px on the SE.
 */
const IPHONES = [
  { name: 'SE 2nd/3rd gen', width: 375, height: 667, bars: 119 },
  { name: 'X, XS, 11 Pro, 12 mini, 13 mini', width: 375, height: 812, bars: 193 },
  { name: 'XR, XS Max, 11, 11 Pro Max', width: 414, height: 896, bars: 193 },
  { name: '12, 12 Pro, 13, 13 Pro, 14, 16e', width: 390, height: 844, bars: 193 },
  { name: '12 Pro Max, 13 Pro Max, 14 Plus', width: 428, height: 926, bars: 193 },
  { name: '14 Pro, 15, 15 Pro, 16', width: 393, height: 852, bars: 193 },
  { name: '14 Pro Max, 15 Plus, 15 Pro Max, 16 Plus', width: 430, height: 932, bars: 193 },
  { name: '16 Pro, 17, 17 Pro', width: 402, height: 874, bars: 193 },
  { name: '16 Pro Max, 17 Pro Max', width: 440, height: 956, bars: 193 },
]
const IPHONE_SIZES = IPHONES.flatMap(p => [
  { width: p.width, height: p.height },
  { width: p.width, height: p.height - p.bars },
])

const SIZES = [
  { width: 320, height: 568 },
  ...IPHONE_SIZES,
  { width: 844, height: 390 },
  { width: 768, height: 1024 },
  { width: 1024, height: 768 },
]
const LONG_NAME = 'Christopher Vanderbijlpark-Montgomery'
const HOME: [string, string] = ['Pat Player', 'Alex Adams']
const AWAY: [string, string] = [LONG_NAME, 'Opp Two']
const PAD_BUTTONS = ['0 Dot', '1 Single', '2 Two', '3 Three', '4 Four', '6 Six', 'Wide', 'No ball', 'Bye', 'Leg bye',
  'Swap strike', 'Scorecard', 'More…']

async function expectPadInside(page: Page, skip: readonly string[] = []) {
  const vp = page.viewportSize()!
  const where = `${vp.width}×${vp.height}`
  const buttons = [
    ...PAD_BUTTONS.filter(n => !skip.includes(n)).map(name => ({ name, loc: page.getByRole('button', { name, exact: true }) })),
    { name: 'Wicket', loc: page.getByRole('button', { name: /^Wicket/ }) },
  ]
  for (const { name, loc } of buttons) {
    const box = await loc.boundingBox()
    expect(box, `${name} at ${where}`).not.toBeNull()
    expect(box!.height, `${name} is at least 44px tall at ${where}`).toBeGreaterThanOrEqual(44)
    const inside = box!.x >= 0 && box!.y >= 0 && box!.x + box!.width <= vp.width + 0.5 && box!.y + box!.height <= vp.height + 0.5
    expect(inside, `${name} inside ${where}: ${JSON.stringify(box)}`).toBe(true)
  }
  // Key labels are never clipped.
  for (const name of ['Wicket', ...PAD_BUTTONS.filter(n => !skip.includes(n))]) {
    const loc = name === 'Wicket' ? page.getByRole('button', { name: /^Wicket/ }) : page.getByRole('button', { name, exact: true })
    const m = await loc.evaluate(el => ({ sw: el.scrollWidth, cw: el.clientWidth }))
    expect(m.sw, `${name} label fits its key at ${where}: ${JSON.stringify(m)}`).toBeLessThanOrEqual(m.cw + 1)
  }
}

async function expectNoPageScroll(page: Page) {
  const m = await page.evaluate(() => {
    const el = document.scrollingElement!
    return { sh: el.scrollHeight, sw: el.scrollWidth, ih: window.innerHeight, iw: window.innerWidth }
  })
  expect(m.sh, `scrollHeight ${JSON.stringify(m)}`).toBeLessThanOrEqual(m.ih + 1)
  expect(m.sw, `scrollWidth ${JSON.stringify(m)}`).toBeLessThanOrEqual(m.iw)
  // Screen-tall, never 0px: with a 0px document (everything on the scorer is fixed) iOS 26 Safari painted only the
  // pad, leaving the score bar and match panel blank.
  const doc = await page.evaluate(() => Math.round(document.documentElement.getBoundingClientRect().height))
  expect(doc, 'document height').toBeGreaterThanOrEqual(m.ih - 1)
}

async function shot(page: Page, name: string) {
  const dir = process.env.SCORER_LAYOUT_SHOTS
  if (dir) await page.screenshot({ path: `${dir}/${name}.png` })
}

test('the pad fits with no page scroll at every supported size', async ({ page }) => {
  const match = await createMatch({ xiSize: 2, overs: 3 })
  await openScorer(page, match.id)
  await setUpTwoASide(page, HOME, AWAY, LONG_NAME)
  // A full first over, a change of bowler and one ball of over 2, so the tablet's previous over shows.
  await ball(page, '4', '4/0', '0.1')
  for (const overs of ['0.2', '0.3', '0.4', '0.5', '1.0']) await ball(page, '0', '4/0', overs)
  // Club mode: the bowler picker opens on its own after the over's last legal ball.
  await choosePlayer(page, /who bowls next\?$/, 'Opp Two')
  await ball(page, '1', '5/0', '1.1')
  await expect(page.getByTestId('batter-name').first()).toBeVisible()

  const panel = page.getByTestId('match-panel')
  for (const size of SIZES) {
    await page.setViewportSize(size)
    await expect(page.getByTestId('scoring-pad')).toBeVisible()
    await expectPadInside(page)
    await expectNoPageScroll(page)
    // Full detail (previous over, bowlers so far) only on a large sideways screen; CSS hides it elsewhere.
    const full = size.width >= 900 && size.height > 500
    for (const text of ['Over 1', 'Bowlers']) {
      if (full) await expect(panel.getByText(text, { exact: true }), `${text} at ${size.width}×${size.height}`).toBeVisible()
      else await expect(panel.getByText(text, { exact: true }), `${text} at ${size.width}×${size.height}`).toBeHidden()
    }
    await shot(page, `scorer-${size.width}x${size.height}`)
  }

  // Undo is in the top bar at every size (in the score card on short screens), named after the last ball.
  for (const size of SIZES) {
    await page.setViewportSize(size)
    const undo = page.getByRole('button', { name: 'Undo 1 run' })
    await expect(undo, `Undo at ${size.width}×${size.height}`).toBeVisible()
    const box = (await undo.boundingBox())!
    expect(box.height).toBeGreaterThanOrEqual(44)
    expect(box.x + box.width, `Undo inside at ${size.width}×${size.height}`).toBeLessThanOrEqual(size.width + 0.5)
  }

  // An armed extra: its strip stands in for the bottom row at 320 and widens nothing.
  await page.setViewportSize(SIZES[0])
  await tap(page, 'No ball')
  await expect(page.getByRole('group', { name: 'No ball: the runs were' })).toBeVisible()
  await expectNoPageScroll(page)
  for (const name of ['off the bat', 'byes', 'leg byes', 'Cancel']) {
    const box = (await page.getByRole('button', { name, exact: true }).boundingBox())!
    expect(box.x + box.width, `${name} inside 320`).toBeLessThanOrEqual(320.5)
  }
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()
})

test('undo removes the ball on the server at once and says what it undid', async ({ page }) => {
  const match = await createMatch({ xiSize: 2, overs: 2 })
  await openScorer(page, match.id)
  await page.setViewportSize({ width: 390, height: 844 })
  await setUpTwoASide(page, HOME, AWAY, LONG_NAME)
  await ball(page, '1', '1/0', '0.1')

  await page.getByRole('button', { name: 'Undo 1 run' }).click()
  const header = page.getByTestId('score-header')
  await expect(header).toContainText('0/0')
  await expect(header).toContainText('0.0 ov')
  await expect(page.getByRole('status').filter({ hasText: 'Undid 1 run' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled()
  await expect.poll(async () => {
    const { count } = await serviceDb().from('ball_events').select('id', { count: 'exact', head: true }).eq('match_id', match.id)
    return count
  }, { message: 'the ball is gone from the server' }).toBe(0)

  await ball(page, '2', '2/0', '0.1')
})

test('free hit, offline and unsynced-ball banners never move the pad', async ({ page, context }) => {
  const match = await createMatch({ xiSize: 2, overs: 2 })
  await openScorer(page, match.id)
  await setUpTwoASide(page, HOME, AWAY, LONG_NAME)
  const upright = [SIZES[0], ...IPHONE_SIZES]
  const padBoxes = async () => ({
    pad: await page.getByTestId('scoring-pad').boundingBox(),
    zero: await page.getByRole('button', { name: '0 Dot', exact: true }).boundingBox(),
  })

  const before: Record<string, Awaited<ReturnType<typeof padBoxes>>> = {}
  for (const size of upright) {
    await page.setViewportSize(size)
    before[`${size.width}x${size.height}`] = await padBoxes()
  }

  await tap(page, 'No ball')
  await tap(page, '+0')
  await expect(page.getByTestId('score-header')).toContainText('1/0')
  await expect(page.getByTestId('chase-line')).toContainText('Free hit next ball')
  await expect(page.getByRole('button', { name: 'Wicket (run out only)' })).toBeVisible()
  await context.setOffline(true)
  await expect(page.getByTestId('offline-banner')).toContainText('OFFLINE')
  // Scoring on while offline queues the balls: the unsynced chip joins the banners (reported on an iPhone).
  await tap(page, '2')
  await expect(page.getByTestId('sync-chip')).toContainText('1 unsynced')
  await tap(page, '0')
  await expect(page.getByTestId('sync-chip')).toContainText('2 unsynced')

  for (const size of upright) {
    await page.setViewportSize(size)
    expect(await padBoxes(), `pad at ${size.width}×${size.height}`).toEqual(before[`${size.width}x${size.height}`])
    await expectPadInside(page)
    await expectNoPageScroll(page)
    // On every iPhone the match panel (batters, bowler, this over) shows whole too: no scrolling inside it.
    if (size.width !== 320) {
      const m = await page.locator('.sl-match').evaluate(el => ({ sh: el.scrollHeight, ch: el.clientHeight }))
      expect(m.sh, `match panel fits at ${size.width}×${size.height}: ${JSON.stringify(m)}`).toBeLessThanOrEqual(m.ch + 1)
      await expect(page.getByRole('button', { name: /Undo/ })).toBeInViewport({ ratio: 1 })
    }
    await shot(page, `scorer-${size.width}x${size.height}-banners`)
  }
  await context.setOffline(false)
})

test('rotating with Wide armed keeps it armed', async ({ page }) => {
  const match = await createMatch({ xiSize: 2, overs: 2 })
  await openScorer(page, match.id)
  await setUpTwoASide(page, HOME, AWAY, LONG_NAME)
  await page.setViewportSize({ width: 390, height: 844 })

  await tap(page, 'Wide')
  const wide = page.getByRole('button', { name: 'Wide', exact: true })
  await expect(wide).toHaveAttribute('aria-pressed', 'true')
  await page.setViewportSize({ width: 844, height: 390 })
  await expect(wide).toHaveAttribute('aria-pressed', 'true')
  await tap(page, '+1')
  await expect(page.getByTestId('score-header')).toContainText('2/0')
  await expect(wide).toHaveAttribute('aria-pressed', 'false')
  await expectPadInside(page)
})

/** RPCs the page calls while `run` runs, apart from the lock heartbeat (it may fall due at any moment). */
/**
 * A ball whose record_ball call has completed: ball() waits for the header, which updates before the request goes
 * out, so a check that no RPC runs afterwards could otherwise catch this ball's own save.
 */
async function ballSaved(page: Page, runs: string, score: string, overs: string) {
  const saved = page.waitForResponse(r => /\/rest\/v1\/rpc\/record_ball/.test(r.url()))
  await ball(page, runs, score, overs)
  await saved
}

async function rpcsDuring(page: Page, run: () => Promise<void>): Promise<string[]> {
  const seen: string[] = []
  const onRequest = (req: { url(): string }) => {
    const m = req.url().match(/\/rest\/v1\/rpc\/([a-z_]+)/)
    if (m && m[1] !== 'renew_scoring_lock') seen.push(m[1])
  }
  page.on('request', onRequest)
  try { await run() } finally { page.off('request', onRequest) }
  return seen
}

test('upright, the Scorecard opens as a dialog and closing it leaves the pad live', async ({ page }) => {
  const match = await createMatch({ xiSize: 2, overs: 2 })
  await openScorer(page, match.id)
  await page.setViewportSize({ width: 390, height: 844 })
  await setUpTwoASide(page, HOME, AWAY, LONG_NAME)
  await ballSaved(page, '4', '4/0', '0.1')

  const dialog = page.getByRole('dialog', { name: 'Scorecard' })
  const rpcs = await rpcsDuring(page, async () => {
    await page.getByRole('button', { name: 'Scorecard', exact: true }).click()
    await expect(dialog).toBeVisible()
    const batting = dialog.getByRole('region', { name: /^Innings 1/ }).getByRole('table').first()
    await expect(batting.getByRole('columnheader', { name: 'Batter' })).toBeVisible()
    await expect(batting.getByRole('row', { name: /Pat Player/ })).toContainText('not out')
    await shot(page, 'scorecard-390x844')
    await dialog.getByRole('button', { name: 'Close scorecard' }).click()
    await expect(dialog).toHaveCount(0)
  })
  expect(rpcs, 'no lock or write calls while the scorecard is open').toEqual([])

  await ball(page, '1', '5/0', '0.2')
})

test('a phone sideways opens the Scorecard as a dialog too (no tabs) and the pad stays live', async ({ page }) => {
  const match = await createMatch({ xiSize: 2, overs: 2 })
  await openScorer(page, match.id)
  await page.setViewportSize({ width: 844, height: 390 })
  await setUpTwoASide(page, HOME, AWAY, LONG_NAME)
  await ball(page, '4', '4/0', '0.1')
  await expect(page.getByRole('tablist')).toBeHidden()

  const dialog = page.getByRole('dialog', { name: 'Scorecard' })
  const rpcs = await rpcsDuring(page, async () => {
    await page.getByRole('button', { name: 'Scorecard', exact: true }).click()
    await expect(dialog).toBeVisible()
    await expect(dialog.getByRole('columnheader', { name: 'Batter' }).first()).toBeVisible()
    await shot(page, 'scorecard-844x390')
    await dialog.getByRole('button', { name: 'Close scorecard' }).click()
    await expect(dialog).toHaveCount(0)
  })
  expect(rpcs, 'no lock or write calls while the scorecard is open').toEqual([])
  await expect(page.getByTestId('match-panel')).toBeVisible()
  await ball(page, '1', '5/0', '0.2')
})

test('a tablet sideways: the Scorecard tab shows the card beside a live pad', async ({ page }) => {
  const match = await createMatch({ xiSize: 2, overs: 2 })
  await openScorer(page, match.id)
  await page.setViewportSize({ width: 1024, height: 768 })
  await setUpTwoASide(page, HOME, AWAY, LONG_NAME)
  await ballSaved(page, '4', '4/0', '0.1')

  const tabs = page.getByRole('tablist')
  const panel = page.getByRole('tabpanel', { name: 'Scorecard' })
  const rpcs = await rpcsDuring(page, async () => {
    await tabs.getByRole('tab', { name: 'Scorecard' }).click()
    await expect(panel.getByRole('columnheader', { name: 'Batter' }).first()).toBeVisible()
    await expect(page.getByTestId('match-panel')).toBeHidden()
    await shot(page, 'scorecard-1024x768')
  })
  expect(rpcs, 'no lock or write calls while the scorecard is open').toEqual([])
  await expectPadInside(page)
  await expectNoPageScroll(page)

  // The pad still scores, and the open card follows the ball.
  await ball(page, '1', '5/0', '0.2')
  await expect(panel.getByRole('region', { name: /^Innings 1/ })).toContainText('5/0 (0.2 ov)')

  // Back to Match; the top bar's Scorecard button selects the tab here rather than opening a dialog.
  await tabs.getByRole('tab', { name: 'Match' }).click()
  await expect(page.getByTestId('match-panel')).toBeVisible()
  await page.getByRole('button', { name: 'Scorecard', exact: true }).click()
  await expect(tabs.getByRole('tab', { name: 'Scorecard' })).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByRole('dialog', { name: 'Scorecard' })).toHaveCount(0)
})
