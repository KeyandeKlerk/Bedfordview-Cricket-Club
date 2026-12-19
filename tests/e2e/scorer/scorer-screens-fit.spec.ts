import { test, expect, type Page } from '@playwright/test'
import { createMatch } from '../helpers/cricket'
import { authFile } from '../helpers/personas'
import { ball, choosePlayer, openScorer, pickOpeningBowler, setUpTwoASide, tap } from '../helpers/scorer-ui'

/**
 * scorer_screens_fit: every scorer screen other than the pad itself works on a 320×568 phone — the setup steps, the
 * innings break, the end-of-innings / end-of-match prompts, each Match options dialog, the wicket pop-up (with
 * More…), the professional annotation panel and the lock banner. On each: nothing scrolls sideways, nothing sits
 * off the side of the screen, no pop-up is taller than the screen (they scroll inside), and every visible button is at
 * least 44×44.
 */

const SMALL = { width: 320, height: 568 }
const HOME: [string, string] = ['Pat Player', 'Alex Adams']
const AWAY: [string, string] = ['Opp One', 'Opp Two']

async function shot(page: Page, name: string) {
  const dir = process.env.SCORER_LAYOUT_SHOTS
  if (dir) await page.screenshot({ path: `${dir}/fit-${name}.png` })
}

/**
 * What does not fit on the current screen, measured in the page: sideways page scroll; pop-ups, buttons, links or
 * pictures off the side; pop-ups taller than the screen; content wider than its box (spilling out, or scrolling
 * sideways inside it); and buttons or links under 44×44.
 */
async function fitProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const iw = window.innerWidth
    const ih = window.innerHeight
    const problems: string[] = []
    const sw = document.scrollingElement!.scrollWidth
    if (sw > iw) problems.push(`page scrolls sideways: scrollWidth ${sw} > ${iw}`)
    const visible = (el: Element) => {
      const r = el.getBoundingClientRect()
      return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'
    }
    const name = (el: Element) =>
      (el.getAttribute('aria-label') || el.textContent || el.tagName).replace(/\s+/g, ' ').trim().slice(0, 40)
    // Next's dev-mode badge is not part of the app.
    const app = (el: Element) => !el.closest('nextjs-portal')

    for (const el of document.querySelectorAll('[role="dialog"], button, a[href], svg')) {
      if (!visible(el) || !app(el)) continue
      // Allow-list: the compact this-over ball dots (30px, beside Undo on the scoring screen) belong to the pad
      // layout (scorer-layout.spec.ts), not to these screens; they show behind every pop-up.
      if (el.matches('button.ball-dot')) continue
      const r = el.getBoundingClientRect()
      if (r.left < -0.5 || r.right > iw + 0.5) {
        problems.push(`${el.tagName.toLowerCase()} "${name(el)}" off the side: ${Math.round(r.left)}..${Math.round(r.right)}`)
      }
      if (el.getAttribute('role') === 'dialog' && (r.top < -0.5 || r.bottom > ih + 0.5)) {
        problems.push(`dialog "${el.getAttribute('aria-label')}" taller than the screen: ${Math.round(r.top)}..${Math.round(r.bottom)}`)
      }
      if (el.matches('button, a[href]') && (r.width < 43.5 || r.height < 43.5)) {
        problems.push(`${el.tagName.toLowerCase()} "${name(el)}" is ${Math.round(r.width)}×${Math.round(r.height)}`)
      }
    }

    // Content wider than its box: spilling out (overflow visible) or scrolling sideways inside it. Clipped content
    // (overflow hidden, e.g. ellipsis) is intended. Only the innermost offender is reported.
    const wide: HTMLElement[] = []
    for (const el of document.body.querySelectorAll<HTMLElement>('*')) {
      if (!(el instanceof HTMLElement) || !visible(el) || !app(el) || el.clientWidth === 0) continue
      const ox = getComputedStyle(el).overflowX
      if (ox === 'hidden' || ox === 'clip') continue
      if (el.scrollWidth > el.clientWidth + 1) wide.push(el)
    }
    for (const el of wide) {
      if (wide.some(other => other !== el && el.contains(other))) continue
      problems.push(`"${name(el)}" is wider than its box: ${el.scrollWidth} > ${el.clientWidth}`)
    }
    return problems
  })
}

async function expectFits(page: Page, where: string) {
  await shot(page, where.replace(/[^a-z0-9]+/gi, '-').toLowerCase())
  expect.soft(await fitProblems(page), where).toEqual([])
}

/** Wicket after 500ms of simulated time (the tap debounce); its accessible name also holds the W icon. */
async function tapWicket(page: Page) {
  await page.clock.fastForward(500)
  await page.getByRole('button', { name: /^Wicket/ }).click()
}

/** Each extra, armed (its strip stands in for the bottom row): check it, then disarm with Cancel. */
async function checkPadPopups(page: Page) {
  for (const name of ['Wide', 'No ball', 'Bye', 'Leg bye']) {
    await tap(page, name)
    await expect(page.getByRole('button', { name, exact: true })).toHaveAttribute('aria-pressed', 'true')
    await expectFits(page, `pad ${name} armed`)
    await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  }
}

/** Each entry under More…: open it, check it, close it (Escape, or its own way back). */
async function checkMatchOptions(page: Page, entries: string[]) {
  for (const entry of entries) {
    await tap(page, 'More…')
    await expectFits(page, 'more menu')
    await page.getByRole('button', { name: entry, exact: true }).click()
    if (entry === 'End innings now') {
      await page.getByRole('button', { name: 'Other' }).click()
      await expectFits(page, entry)
      await page.getByRole('button', { name: '← Back' }).click()
      await page.getByRole('button', { name: 'Close more options' }).click()
    } else {
      const dialog = page.getByRole('dialog').last()
      await expect(dialog).toBeVisible()
      await expectFits(page, entry)
      if (entry === 'Rain or bad light') {
        // Each step of the rain flow fits too.
        for (const opt of ['Shorten the innings', 'Pause, carry on later', 'No more play today']) {
          await dialog.getByRole('button', { name: new RegExp(`^${opt}`) }).click()
          await expectFits(page, `rain: ${opt}`)
          await page.getByRole('button', { name: 'Back', exact: true }).click()
        }
      }
      await page.keyboard.press('Escape')
      await expect(page.getByRole('dialog')).toHaveCount(0)
    }
  }
}

test('setup, wicket, match options, innings break and the end prompts fit 320×568', async ({ page }) => {
  const match = await createMatch({ xiSize: 2, overs: 1 })
  await openScorer(page, match.id)
  await page.setViewportSize(SMALL)
  await setUpTwoASide(page, HOME, AWAY, 'Opp Two', step => expectFits(page, `setup ${step}`))
  await expectFits(page, 'scoring')

  await ball(page, '1', '1/0', '0.1')
  await checkPadPopups(page)
  await checkMatchOptions(page, [
    'Edit a ball', 'Change bowler for an over', 'More runs (5, 7…)', 'Penalty runs', 'Bowler injured mid-over', 'Hand scoring to someone else',
    'Rain or bad light', 'End innings now', 'Declare innings', 'Abandon match…',
  ])

  // The wicket sheet, with Other… open; Bowled ends a 2-a-side innings (one wicket is all out).
  await tapWicket(page)
  const wicket = page.getByRole('dialog', { name: 'Wicket' })
  await expectFits(page, 'wicket')
  await wicket.getByRole('button', { name: 'Other…' }).click()
  await expectFits(page, 'wicket other')
  await wicket.getByRole('button', { name: 'Bowled' }).click()
  await expect(page.getByRole('heading', { name: 'Innings Over?' })).toBeVisible()
  await expectFits(page, 'innings over')
  await page.getByRole('button', { name: 'End innings', exact: true }).click()

  await expect(page.getByText(/need \d+ to win/)).toBeVisible()
  await expectFits(page, 'innings break')
  await page.getByRole('button', { name: 'Rain? Revise the target (DLS)' }).click()
  await expectFits(page, 'innings break DLS')
  await page.getByRole('button', { name: /^Start .*'s innings$/ }).click()
  await expectFits(page, 'innings 2 openers')
  await expect(page.getByRole('button', { name: 'On strike Opp One' })).toBeVisible()
  await page.getByRole('button', { name: /^On strike/ }).click()
  await expectFits(page, 'innings 2 pick on strike')
  await choosePlayer(page, 'Choose opener') // keeps the preselected opener
  await pickOpeningBowler(page, 'Alex Adams')
  await page.getByRole('button', { name: 'Start scoring' }).click()
  await expect(page.getByTestId('score-header')).toContainText('0/0')
  await checkMatchOptions(page, ['Rain or bad light'])

  await ball(page, '4', '4/0', '0.1')
  await expect(page.getByRole('heading', { name: 'Match Over?' })).toBeVisible()
  await expectFits(page, 'match over')
  await page.getByRole('button', { name: 'Review result' }).click()
  await expect(page.getByRole('region', { name: 'Result' })).toBeVisible()
  await expectFits(page, 'match review')
  await page.getByRole('button', { name: 'Finish match and publish result' }).click()
  await expect(page.getByRole('heading', { name: 'Match finished' })).toBeVisible()
  await expectFits(page, 'match complete')
})

test('upright phone: the wicket Other… path records a dismissal outside the grid', async ({ page }) => {
  const match = await createMatch({ xiSize: 2, overs: 2 })
  await openScorer(page, match.id)
  await page.setViewportSize({ width: 390, height: 844 })
  await setUpTwoASide(page, HOME, AWAY, 'Opp Two')
  await ball(page, '1', '1/0', '0.1')

  await tapWicket(page)
  const wicket = page.getByRole('dialog', { name: 'Wicket' })
  await expect(wicket.getByRole('button', { name: 'Hit wicket' })).toHaveCount(0)
  await wicket.getByRole('button', { name: 'Other…' }).click()
  await wicket.getByRole('button', { name: 'Hit wicket' }).click()
  await expect(wicket).toHaveCount(0)
  await expect(page.getByTestId('score-header')).toContainText('1/1')
})

test('professional mode: the annotation panel fits 320×568 with Skip on screen', async ({ page }) => {
  const match = await createMatch({ xiSize: 2, overs: 2, scoringMode: 'professional' })
  await openScorer(page, match.id)
  await page.setViewportSize(SMALL)
  await setUpTwoASide(page, HOME, AWAY, 'Opp Two')
  await tap(page, '1')

  const panel = page.getByRole('dialog', { name: 'Annotate ball' })
  await expect(panel).toBeVisible()
  await expectFits(page, 'annotation')
  for (const skip of await panel.getByRole('button', { name: /^Skip/ }).all()) await expect(skip).toBeInViewport({ ratio: 1 })
  await panel.getByRole('button', { name: 'Skip', exact: true }).click()
  await expect(panel).toHaveCount(0)
  await expect(page.getByTestId('score-header')).toContainText('1/0')
})

test('the lock banner and its Accept handover button fit 320×568', async ({ page, browser }) => {
  const match = await createMatch({ xiSize: 2, overs: 2 })
  await openScorer(page, match.id)
  await setUpTwoASide(page, HOME, AWAY, 'Opp Two')
  await ball(page, '1', '1/0', '0.1')

  const bCtx = await browser.newContext({ storageState: authFile('admin'), viewport: SMALL })
  const b = await bCtx.newPage()
  await openScorer(b, match.id)
  const banner = b.getByTestId('lock-banner')
  await expect(banner).toContainText('is scoring this match')
  await expectFits(b, 'lock banner')
  await expect(banner.getByRole('button', { name: 'Try again' })).toBeInViewport({ ratio: 1 })

  await tap(page, 'More…')
  await page.getByRole('button', { name: 'Hand scoring to someone else' }).click()
  await page.getByRole('button', { name: 'Scorer (admin)', exact: true }).click()
  await page.getByRole('button', { name: 'Hand Over', exact: true }).click()

  const accept = banner.getByRole('button', { name: 'Accept handover' })
  await expect(async () => {
    await b.clock.fastForward(10_000)
    await expect(accept).toBeVisible({ timeout: 1_000 })
  }).toPass({ timeout: 30_000 })
  await expectFits(b, 'lock banner handover')
  // Reachable without scrolling inside the (height-capped) banner.
  await expect(accept).toBeInViewport({ ratio: 1 })
  await expect(banner.getByRole('button', { name: 'Try again' })).toBeInViewport({ ratio: 1 })
  const [bannerBox, acceptBox] = [await banner.boundingBox(), await accept.boundingBox()]
  expect(acceptBox!.y + acceptBox!.height).toBeLessThanOrEqual(bannerBox!.y + bannerBox!.height + 0.5)
  await bCtx.close()
})
