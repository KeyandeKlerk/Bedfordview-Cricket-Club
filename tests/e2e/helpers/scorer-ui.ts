import { expect, type Page } from '@playwright/test'

/**
 * Scorer-screen helpers. The run buttons debounce taps 400ms apart (Date.now()), so specs install Playwright's
 * clock and fast-forward it between taps — simulated time, never a real sleep. Every tap then waits for UI evidence.
 */
export async function openScorer(page: Page, matchId: string): Promise<void> {
  await page.clock.install()
  await page.goto(`/admin/matches/${matchId}/score`)
}

/** "Ready to score?": opens a side's XI sheet ('ours' or 'opp'). */
export async function openXI(page: Page, which: 'ours' | 'opp'): Promise<void> {
  await page.getByTestId(`xi-row-${which}`).getByRole('button').click()
  await expect(page.getByRole('dialog', { name: / XI$/ })).toBeVisible()
}

/** Closes the open XI sheet (its Done button). */
export async function closeXI(page: Page): Promise<void> {
  await page.getByRole('button', { name: /^Done · / }).click()
  await expect(page.getByRole('dialog', { name: / XI$/ })).toHaveCount(0)
}

/** Opening bowler: one tap in the grid on "Who's opening?". */
export async function pickOpeningBowler(page: Page, name: string): Promise<void> {
  const grid = page.getByRole('group', { name: 'Opening bowler · tap one' })
  const btn = grid.getByRole('button', { name, exact: true })
  if (!(await btn.count())) await page.getByRole('button', { name: /^Show all/ }).click()
  await btn.click()
  await expect(btn).toHaveAttribute('aria-pressed', 'true')
}

/**
 * XI sheet, opposition (open it first): a name already on the opponent's player list is ticked; anyone else is typed into the next empty
 * new-player row (first name = all but the last word, surname = the last word).
 */
export async function pickOpposition(page: Page, names: readonly string[]): Promise<void> {
  let row = 1
  for (const name of names) {
    const listed = page.getByRole('checkbox', { name, exact: true })
    if (await listed.count()) { await listed.check(); continue }
    const first = page.getByRole('textbox', { name: `First name of new player ${row}` })
    if (!(await first.count())) await page.getByRole('button', { name: '+ Add player' }).click()
    const parts = name.trim().split(/\s+/)
    const surname = parts.pop()!
    await first.fill(parts.join(' '))
    await page.getByRole('textbox', { name: `Surname of new player ${row}` }).fill(surname)
    row++
  }
}

/** XI sheet, ours (open it first): tick our players (search by first name). */
export async function pickOurs(page: Page, names: readonly string[]): Promise<void> {
  for (const name of names) {
    await page.getByPlaceholder('Search players...').fill(name.split(' ')[0])
    await page.locator('label', { hasText: name }).locator('input[type="checkbox"]').check()
  }
  await page.getByPlaceholder('Search players...').fill('')
}

/** XI sheet: captain and keeper on the open sheet. */
export async function pickCaptainKeeper(page: Page, captain: string, keeper: string): Promise<void> {
  await page.getByRole('combobox', { name: / captain$/ }).selectOption({ label: captain })
  await page.getByRole('combobox', { name: / keeper$/ }).selectOption({ label: keeper })
}

/**
 * Setup for a 2-a-side fixture: "Ready to score?" (both XI sheets with captain and keeper, the toss: us, bat), then
 * "Who's opening?" → scoring screen. `atStep` runs once on each screen (filled in, before moving on): specs that
 * check every setup screen, or change the free-hit rule on "Ready to score?" (`step === 'toss'`).
 */
export async function setUpTwoASide(
  page: Page, home: [string, string], away: [string, string], bowler: string,
  atStep: (step: string) => Promise<void> = async () => {},
): Promise<void> {
  await expect(page.getByRole('heading', { level: 1, name: 'Ready to score?' })).toBeVisible()
  await openXI(page, 'ours')
  await pickOurs(page, home)
  await pickCaptainKeeper(page, home[0], home[1])
  await atStep('teams (ours)')
  await closeXI(page)
  await openXI(page, 'opp')
  await pickOpposition(page, away)
  await pickCaptainKeeper(page, away[0], away[1])
  await atStep('teams (opposition)')
  await closeXI(page)

  const toss = page.getByRole('group', { name: 'Who won the toss?' })
  await toss.getByRole('button', { name: 'LDCC', exact: true }).click() // seeded club short name
  await page.getByRole('button', { name: 'Bat', exact: true }).click()
  await atStep('toss')
  await page.getByRole('button', { name: 'Next: openers' }).click()

  // Batting positions 1 and 2 (the order ticked) are preselected; the bowler is chosen.
  await expect(page.getByRole('button', { name: `On strike ${home[0]}` })).toBeVisible()
  await expect(page.getByRole('button', { name: `Non-striker ${home[1]}` })).toBeVisible()
  await pickOpeningBowler(page, bowler)
  await atStep('openers')
  await page.getByRole('button', { name: 'Start scoring' }).click()
  await expect(page.getByTestId('score-header')).toContainText('0/0')
}

/** The run keys' accessible names ("4" → "4 Four"). */
export const RUN_KEY: Record<string, string> = { 0: '0 Dot', 1: '1 Single', 2: '2 Two', 3: '3 Three', 4: '4 Four', 6: '6 Six' }

/** One tap on a scorer button after 500ms of simulated time (clears the tap debounce). A run digit taps its key. */
export async function tap(page: Page, name: string): Promise<void> {
  await page.clock.fastForward(500)
  await page.getByRole('button', { name: RUN_KEY[name] ?? name, exact: true }).click()
}

/**
 * In a player picker (next batter, bowler, innings openers): one tap on the row by name, or on the suggested row
 * (marked "Next in" / "Suggested") when `name` is omitted. There is no confirm step (redesign §6.5).
 */
export async function choosePlayer(page: Page, dialogName: string | RegExp, name?: string): Promise<void> {
  const dialog = page.getByRole('dialog', { name: dialogName })
  await expect(dialog).toBeVisible()
  if (name) await dialog.getByRole('button', { name, exact: true }).click()
  else await dialog.locator('button[data-suggested="true"]').click()
  await expect(dialog).toHaveCount(0)
}

/** Taps a run button and waits until the header shows `score` and `overs`. */
export async function ball(page: Page, runs: string, score: string, overs: string): Promise<void> {
  await tap(page, runs)
  const header = page.getByTestId('score-header')
  await expect(header).toContainText(score)
  await expect(header).toContainText(`${overs} ov`)
}
