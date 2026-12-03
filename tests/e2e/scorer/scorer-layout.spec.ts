import { test, expect, type Page } from '@playwright/test'
import { createMatch } from '../helpers/cricket'
import { serviceDb } from '../helpers/db'
import { ball, openScorer, setUpTwoASide, tap } from '../helpers/scorer-ui'

/**
 * scorer_layout: the scoring screen fits every supported size with no page scroll. Every run key, Wicket, the
 * extras, 5+ and ⚙ Match options sit inside the viewport, upright (one column, pad at the bottom) and sideways
 * (two columns). Banners never push the pad off-screen, a long name never widens the page, and rotating with a
 * pop-up open keeps it open (the layout switch is CSS-only). The scorecard opens as a full-height dialog on a phone
 * (upright or sideways) and as a tab beside the pad on a tablet sideways, without any lock or write call.
 */

const SIZES = [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 844, height: 390 },
  { width: 768, height: 1024 },
  { width: 1024, height: 768 },
]
const LONG_NAME = 'Christopher Vanderbijlpark-Montgomery'
const HOME: [string, string] = ['Pat Player', 'Alex Adams']
const AWAY: [string, string] = [LONG_NAME, 'Opp Two']
const PAD_BUTTONS = ['0', '1', '2', '3', '4', '6', 'Wide', 'No Ball', 'Bye', 'Leg Bye', '5+', '⚙ Match options']

async function expectPadInside(page: Page) {
  const vp = page.viewportSize()!
  const where = `${vp.width}×${vp.height}`
  const buttons = [
    ...PAD_BUTTONS.map(name => ({ name, loc: page.getByRole('button', { name, exact: true }) })),
    { name: 'Wicket', loc: page.getByRole('button', { name: /WICKET/ }) },
  ]
  for (const { name, loc } of buttons) {
    const box = await loc.boundingBox()
    expect(box, `${name} at ${where}`).not.toBeNull()
    const inside = box!.x >= 0 && box!.y >= 0 && box!.x + box!.width <= vp.width + 0.5 && box!.y + box!.height <= vp.height + 0.5
    expect(inside, `${name} inside ${where}: ${JSON.stringify(box)}`).toBe(true)
  }
}

async function expectNoPageScroll(page: Page) {
  const m = await page.evaluate(() => {
    const el = document.scrollingElement!
    return { sh: el.scrollHeight, sw: el.scrollWidth, ih: window.innerHeight, iw: window.innerWidth }
  })
  expect(m.sh, `scrollHeight ${JSON.stringify(m)}`).toBeLessThanOrEqual(m.ih + 1)
  expect(m.sw, `scrollWidth ${JSON.stringify(m)}`).toBeLessThanOrEqual(m.iw)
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
  const choose = page.getByRole('dialog', { name: 'Select Bowler' })
  await expect(choose).toBeVisible()
  await choose.getByRole('button', { name: /Opp Two/ }).click()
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

  // The undo confirm in the over row truncates rather than widening the page at 320.
  await page.setViewportSize(SIZES[0])
  await page.getByRole('button', { name: 'Undo last ball' }).click()
  await expect(page.getByRole('group', { name: 'Confirm undo' })).toBeVisible()
  await expectNoPageScroll(page)
  await expectPadInside(page)
  await page.getByRole('button', { name: 'Keep' }).click()
})

test('undo asks first, then removes the ball on the server', async ({ page }) => {
  const match = await createMatch({ xiSize: 2, overs: 2 })
  await openScorer(page, match.id)
  await page.setViewportSize({ width: 390, height: 844 })
  await setUpTwoASide(page, HOME, AWAY, LONG_NAME)
  await ball(page, '1', '1/0', '0.1')

  await page.getByRole('button', { name: 'Undo last ball' }).click()
  await page.getByRole('button', { name: 'Yes, undo' }).click()
  const header = page.getByTestId('score-header')
  await expect(header).toContainText('0/0')
  await expect(header).toContainText('0.0 ov')
  await expect(page.getByRole('button', { name: 'Undo last ball' })).toHaveCount(0)
  await expect.poll(async () => {
    const { count } = await serviceDb().from('ball_events').select('id', { count: 'exact', head: true }).eq('match_id', match.id)
    return count
  }, { message: 'the ball is gone from the server' }).toBe(0)

  await ball(page, '2', '2/0', '0.1')
})

test('free hit and offline banners never move the pad', async ({ page, context }) => {
  const match = await createMatch({ xiSize: 2, overs: 2 })
  await openScorer(page, match.id)
  await setUpTwoASide(page, HOME, AWAY, LONG_NAME)
  const upright = [SIZES[0], SIZES[1]]
  const padBoxes = async () => ({
    pad: await page.getByTestId('scoring-pad').boundingBox(),
    zero: await page.getByRole('button', { name: '0', exact: true }).boundingBox(),
  })

  const before: Record<string, Awaited<ReturnType<typeof padBoxes>>> = {}
  for (const size of upright) {
    await page.setViewportSize(size)
    before[size.width] = await padBoxes()
  }

  await tap(page, 'No Ball')
  await page.getByRole('dialog', { name: 'Extra runs' }).getByRole('button', { name: 'Confirm', exact: true }).click()
  await expect(page.getByTestId('score-header')).toContainText('1/0')
  await expect(page.getByText('⚡ FREE HIT')).toBeVisible()
  await context.setOffline(true)
  await expect(page.getByText('OFFLINE — balls are being saved locally')).toBeVisible()

  for (const size of upright) {
    await page.setViewportSize(size)
    expect(await padBoxes(), `pad at ${size.width}×${size.height}`).toEqual(before[size.width])
    await expectPadInside(page)
    await expectNoPageScroll(page)
    await shot(page, `scorer-${size.width}x${size.height}-banners`)
  }
  await context.setOffline(false)
})

test('rotating with the Wide pop-up open keeps it open', async ({ page }) => {
  const match = await createMatch({ xiSize: 2, overs: 2 })
  await openScorer(page, match.id)
  await setUpTwoASide(page, HOME, AWAY, LONG_NAME)
  await page.setViewportSize({ width: 390, height: 844 })

  await tap(page, 'Wide')
  const dialog = page.getByRole('dialog', { name: 'Extra runs' })
  await expect(dialog).toBeVisible()
  await page.setViewportSize({ width: 844, height: 390 })
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toHaveCount(0)
  await expectPadInside(page)
})

/** RPCs the page calls while `run` runs, apart from the lock heartbeat (it may fall due at any moment). */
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
  await ball(page, '4', '4/0', '0.1')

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
  await ball(page, '4', '4/0', '0.1')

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
