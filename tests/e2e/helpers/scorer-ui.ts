import { expect, type Page } from '@playwright/test'

/**
 * Scorer-screen helpers. The run buttons debounce taps 400ms apart (Date.now()), so specs install Playwright's
 * clock and fast-forward it between taps — simulated time, never a real sleep. Every tap then waits for UI evidence.
 */
export async function openScorer(page: Page, matchId: string): Promise<void> {
  await page.clock.install()
  await page.goto(`/admin/matches/${matchId}/score`)
}

/**
 * Opposition XI step: a name already on the opponent's player list is ticked; anyone else is typed into the next empty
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

/**
 * Steps 1–5 for a 2-a-side fixture: XIs, captain/keeper, toss (us, bat), openers → scoring screen. `atStep` runs
 * once on each step's screen (filled in, before moving on): specs that check every setup screen, or change the
 * free-hit rule on the toss step (`step === 'toss'`).
 */
export async function setUpTwoASide(
  page: Page, home: [string, string], away: [string, string], bowler: string,
  atStep: (step: string) => Promise<void> = async () => {},
): Promise<void> {
  for (const name of home) {
    await page.getByPlaceholder('Search players...').fill(name.split(' ')[0])
    await page.locator('label', { hasText: name }).locator('input[type="checkbox"]').check()
  }
  await atStep('home XI')
  await page.getByRole('button', { name: 'Confirm Squad (2/2) →' }).click()
  await pickOpposition(page, away)
  await atStep('opposition XI')
  await page.getByRole('button', { name: 'Confirm (2/2) →' }).click()

  const selects = page.locator('select')
  await expect(selects).toHaveCount(4) // captain + keeper per side
  for (let i = 0; i < 4; i++) await selects.nth(i).selectOption({ index: (i % 2) + 1 })
  await atStep('captain and keeper')
  await page.getByRole('button', { name: 'Continue →' }).click()

  await page.getByRole('button', { name: 'LDCC (us)' }).click() // seeded club short name
  await page.getByRole('button', { name: 'bat', exact: true }).click()
  await atStep('toss')
  await page.getByRole('button', { name: 'Continue →' }).click()

  for (const name of [...home, bowler]) {
    await page.getByText('Select player...').first().click()
    await page.getByText(name, { exact: true }).last().click()
  }
  await atStep('openers')
  await page.getByRole('button', { name: 'Start Scoring →' }).click()
  await expect(page.getByTestId('score-header')).toContainText('0/0')
}

/** One tap on a scorer button after 500ms of simulated time (clears the tap debounce). */
export async function tap(page: Page, name: string): Promise<void> {
  await page.clock.fastForward(500)
  await page.getByRole('button', { name, exact: true }).click()
}

/** Taps a run button and waits until the header shows `score` and `overs`. */
export async function ball(page: Page, runs: string, score: string, overs: string): Promise<void> {
  await tap(page, runs)
  const header = page.getByTestId('score-header')
  await expect(header).toContainText(score)
  await expect(header).toContainText(`${overs} ov`)
}
