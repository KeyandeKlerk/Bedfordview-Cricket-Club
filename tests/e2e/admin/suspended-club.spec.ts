import { test, expect, type Browser } from '@playwright/test'
import { serviceDb, signInAs } from '../helpers/db'
import { createMatch } from '../helpers/cricket'
import { ANON_STATE, authFile, type Persona } from '../helpers/personas'
import { listWindows } from '@/lib/db/availability'

/**
 * suspended_club_read_only (Review Focus 4): with club_entitlements.billing_status = 'suspended' (operator-only,
 * set with the service role and restored afterwards) every signed-in user sees the read-only banner and write
 * controls are disabled with the read-only hint; the scorer screen is read-only; a write that is still attempted
 * (the anonymous contact form) shows the CLUB_SUSPENDED message, never a raw database error.
 */
test.describe.configure({ mode: 'serial' })

const READ_ONLY_HINT = 'The site is read-only right now'
const SUSPENDED_COPY = 'This site is currently suspended, so changes are disabled.'

let originalStatus = 'trial'
let windowId = ''
let matchId = ''

async function setBilling(status: string) {
  const { error } = await serviceDb().from('club_entitlements').update({ billing_status: status }).not('id', 'is', null)
  if (error) throw error
}

test.beforeAll(async () => {
  const { data, error } = await serviceDb().from('club_entitlements').select('billing_status').single()
  if (error) throw error
  originalStatus = data.billing_status
  const windows = await listWindows(await signInAs('coach'))
  windowId = windows.find((w) => w.title === 'Next fixture availability')!.id
  matchId = (await createMatch({ xiSize: 2, inDays: 14 })).id
  await setBilling('suspended')
})

test.afterAll(async () => {
  await setBilling(originalStatus)
})

async function as(browser: Browser, persona: Persona) {
  const ctx = await browser.newContext({ storageState: authFile(persona) })
  return { ctx, page: await ctx.newPage() }
}

test('every signed-in persona sees the read-only banner', async ({ browser }) => {
  for (const persona of ['admin', 'coach', 'scorer', 'shop', 'player', 'guardian'] as const) {
    const { ctx, page } = await as(browser, persona)
    await page.goto('/dashboard')
    await expect(page.locator('[data-club-status="suspended"]'), persona).toHaveText('This site is read-only')
    await ctx.close()
  }
})

test('member write controls are disabled with the read-only hint', async ({ browser }) => {
  const player = await as(browser, 'player')
  await player.page.goto(`/availability/${windowId}`)
  const available = player.page.getByRole('button', { name: /Available/ }).first()
  await expect(available).toBeDisabled()
  await expect(available).toHaveAttribute('title', READ_ONLY_HINT)
  await player.ctx.close()

  const guardian = await as(browser, 'guardian')
  await guardian.page.goto('/dashboard/family')
  await expect(guardian.page.getByRole('button', { name: '+ Add Child' })).toBeDisabled()
  await guardian.ctx.close()
})

test('staff write controls are disabled and the scorer screen is read-only', async ({ browser, page }) => {
  // Admin (this project's persona): enquiries/settings writes disabled.
  await page.goto('/admin/settings')
  await expect(page.getByRole('button', { name: /save/i }).first()).toBeDisabled()

  const coach = await as(browser, 'coach')
  await coach.page.goto('/dashboard/players')
  await expect(coach.page.getByRole('button', { name: /Add Player/i }).first()).toBeDisabled()
  await coach.ctx.close()

  const scorer = await as(browser, 'scorer')
  await scorer.page.goto(`/admin/matches/${matchId}/score`)
  await expect(scorer.page.getByTestId('read-only-banner')).toBeVisible()
  await expect(scorer.page.getByRole('button', { name: /Continue to toss/ })).toHaveCount(0) // team setup is read-only
  await expect(scorer.page.locator('body')).toContainText(READ_ONLY_HINT)
  await scorer.ctx.close()
})

test('an attempted write shows the CLUB_SUSPENDED message', async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: ANON_STATE }) // anonymous: no banner, but the server still refuses writes
  const page = await ctx.newPage()
  await page.goto('/club/contact')
  await page.getByPlaceholder('Your name').fill('Visitor Person')
  await page.getByPlaceholder('your@email.com').fill('visitor@e2e.local.test')
  await page.getByPlaceholder('What is this about?').fill('While suspended')
  await page.getByPlaceholder('What would you like to say?').fill('Is anyone there?')
  await page.getByRole('button', { name: 'Send Message' }).click()
  await expect(page.getByText(SUSPENDED_COPY)).toBeVisible()
  await expect(page.locator('body')).not.toContainText(/P0001|CLUB_SUSPENDED|violates|permission denied/)
  await ctx.close()
})
