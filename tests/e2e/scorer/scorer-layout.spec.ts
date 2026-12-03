import { test, expect, type Page } from '@playwright/test'
import { createMatch } from '../helpers/cricket'
import { ball, openScorer, setUpTwoASide, tap } from '../helpers/scorer-ui'

/**
 * scorer_layout: the scoring screen fits every supported size with no page scroll. Every run key, Wicket, the
 * extras, 5+ and ⚙ Match options sit inside the viewport, upright (one column, pad at the bottom) and sideways
 * (two columns). Banners never push the pad off-screen, a long name never widens the page, and rotating with a
 * pop-up open keeps it open (the layout switch is CSS-only).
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
  const match = await createMatch({ xiSize: 2, overs: 2 })
  await openScorer(page, match.id)
  await setUpTwoASide(page, HOME, AWAY, LONG_NAME)
  await ball(page, '4', '4/0', '0.1')
  await ball(page, '1', '5/0', '0.2')
  await expect(page.getByTestId('bowler-name')).toHaveText(LONG_NAME)

  for (const size of SIZES) {
    await page.setViewportSize(size)
    await expect(page.getByTestId('scoring-pad')).toBeVisible()
    await expectPadInside(page)
    await expectNoPageScroll(page)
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

test('free hit and offline banners at 320×568 leave the pad on screen', async ({ page, context }) => {
  const match = await createMatch({ xiSize: 2, overs: 2 })
  await openScorer(page, match.id)
  await setUpTwoASide(page, HOME, AWAY, LONG_NAME)
  await page.setViewportSize(SIZES[0])

  await tap(page, 'No Ball')
  await page.getByRole('dialog', { name: 'Extra runs' }).getByRole('button', { name: 'Confirm', exact: true }).click()
  await expect(page.getByTestId('score-header')).toContainText('1/0')
  await expect(page.getByText('⚡ FREE HIT')).toBeVisible()

  await context.setOffline(true)
  await expect(page.getByText('OFFLINE — balls are being saved locally')).toBeVisible()
  await expectPadInside(page)
  await expectNoPageScroll(page)
  await shot(page, 'scorer-320x568-banners')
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
