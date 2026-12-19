import { test, expect } from '@playwright/test'
import { createMatch } from '../helpers/cricket'
import { serviceDb } from '../helpers/db'
import { ANON_STATE, authFile } from '../helpers/personas'
import { anonDbWithHeaders } from '../../integration/helpers'
import { createOrder, listProducts } from '@/lib/db/commerce'
import type { Json } from '@/lib/database.types'

/**
 * P3-4: with plan features off (operator-only, set with the service role and restored afterwards) staff are told
 * it is a plan matter, visitors and members get "not found" and no menu link, gated controls are not offered, and an
 * order placed before the switch can still be finished (roadmap 1.1).
 */
test.describe.configure({ mode: 'serial' })

let original: NonNullable<Json> = {}
let order: { reference: string; guestAccessToken: string | null }
const setFeatures = async (features: NonNullable<Json>) => {
  const { error } = await serviceDb().from('club_entitlements').update({ features }).not('id', 'is', null)
  if (error) throw error
}

test.beforeAll(async () => {
  const { data, error } = await serviceDb().from('club_entitlements').select('features').single()
  if (error) throw error
  original = data.features ?? {}
  // Placed while the shop is open; a random client IP keeps repeated runs under the per-IP order limit.
  const n = () => Math.floor(Math.random() * 250)
  const anon = anonDbWithHeaders({ 'x-client-ip': `10.${n()}.${n()}.${n()}` })
  const kit = (await listProducts(anon)).find((p) => p.category === 'kit' && (p.sizes?.length ?? 0) > 0)!
  order = await createOrder(anon, [{ product_id: kit.id, size: kit.sizes![0], qty: 1 }], { name: 'Before Switch', email: 'before@example.com' })
  const off = { matches: true, scoring: true, professional_scoring: false, analytics: false, shop: false, memberships: false, juniors: false, team_management: false, media: false }
  await setFeatures(off)
})

test.afterAll(async () => {
  await setFeatures(original)
})

test('admin: analytics and shop pages explain the plan; settings lists every feature off', async ({ page }) => {
  await page.goto('/stats?view=analysis') // the view is not offered; Leaders shows
  await expect(page.getByRole('radio', { name: 'Leaders' })).toHaveAttribute('aria-checked', 'true')
  await expect(page.getByRole('radio', { name: 'Analysis' })).toHaveCount(0)
  await page.goto('/club/shop')
  await expect(page.getByTestId('feature-off-shop')).toContainText('isn’t on your plan')
  await page.goto('/admin/products')
  await expect(page.getByTestId('feature-off-shop')).toBeVisible()
  await page.goto('/admin/safeguarding')
  await expect(page.getByTestId('feature-off-juniors')).toBeVisible()
  for (const path of ['/admin/news', '/admin/gallery', '/news']) {
    await page.goto(path)
    await expect(page.getByTestId('feature-off-media')).toBeVisible()
  }
  await page.goto('/admin/settings')
  const plan = page.getByTestId('entitlements')
  for (const f of ['professional_scoring', 'analytics', 'shop', 'memberships', 'juniors', 'team_management', 'media']) {
    await expect(plan.locator(`[data-feature="${f}"]`)).toContainText('Off')
  }
})

test('coach: professional scoring is not offered when creating a match', async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: authFile('coach') })
  const page = await ctx.newPage()
  await page.goto('/admin/matches/new')
  await expect(page.getByRole('button', { name: 'Professional' })).toBeDisabled()
  await expect(page.getByTestId('feature-off-professional_scoring')).toContainText('Ask an admin to add it.')
  await ctx.close()
})

test('coach: a fixture can still be made and scored, without team selection', async ({ browser }) => {
  const match = await createMatch({ xiSize: 2, inDays: 6 })
  const coachCtx = await browser.newContext({ storageState: authFile('coach') })
  const coach = await coachCtx.newPage()
  await coach.goto('/admin/matches')
  await expect(coach.getByRole('link', { name: 'Score', exact: true }).first()).toBeVisible()
  await expect(coach.getByRole('link', { name: 'Select XI' })).toHaveCount(0)
  await coach.goto(`/admin/matches/${match.id}/select`)
  await expect(coach.getByTestId('feature-off-team_management')).toBeVisible()
  await coachCtx.close()
  const scorerCtx = await browser.newContext({ storageState: authFile('scorer') })
  const scorer = await scorerCtx.newPage()
  await scorer.goto(`/admin/matches/${match.id}/score`)
  await expect(scorer.getByRole('button', { name: 'Next: openers' })).toBeVisible()
  await scorerCtx.close()
})

test('visitor: no Shop in the menu, the page is not found, an existing order still opens', async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: ANON_STATE })
  const page = await ctx.newPage()
  await page.goto('/')
  const menu = page.locator('.nav-links')
  await expect(menu.getByRole('link', { name: 'Matches' })).toBeVisible()
  for (const href of ['/news', '/news?view=photos']) await expect(page.locator(`a[href="${href}"]`)).toHaveCount(0)
  await page.goto('/club')
  await expect(page.locator('a[href^="/club/shop"], a[href^="/club/membership"]')).toHaveCount(0)
  expect((await page.goto('/club/shop'))!.status()).toBe(404)
  expect((await page.goto('/club/membership'))!.status()).toBe(404)
  for (const path of ['/news', '/news?view=photos']) expect((await page.goto(path))!.status(), path).toBe(404)
  await page.goto(`/order?token=${order.guestAccessToken}`)
  await expect(page.getByTestId('order-reference')).toHaveText(order.reference)
  await expect(page.getByRole('link', { name: 'Continue Shopping' })).toHaveCount(0)
  await ctx.close()
})

test('shop staff: Orders stays while there are orders to finish, and one can be marked paid', async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: authFile('shop') })
  const page = await ctx.newPage()
  await page.goto('/admin')
  const nav = page.getByRole('navigation', { name: 'Admin sections' })
  await expect(nav.getByRole('link', { name: 'Orders' })).toBeVisible()
  await expect(nav.getByRole('link', { name: 'Products' })).toHaveCount(0)
  await nav.getByRole('link', { name: 'Orders' }).click()
  const row = page.locator('tr:has(.ord-ref)', { hasText: order.reference })
  await row.getByRole('button', { name: 'Mark Paid' }).click()
  const form = page.getByRole('group', { name: `Mark ${order.reference} paid` })
  await form.getByLabel('Bank reference').fill('EFT-OFF')
  await form.getByRole('button', { name: 'Confirm paid' }).click()
  await expect(row).not.toContainText('Pending payment')
  await expect(row).toContainText('Paid')
  await page.goto('/admin/memberships')
  await expect(page.getByTestId('feature-off-memberships')).toBeVisible()
  await ctx.close()
})

test('members: the shop is not found and not offered; guardians cannot start adding a child', async ({ browser }) => {
  const player = await browser.newContext({ storageState: authFile('player') })
  const p = await player.newPage()
  expect((await p.goto('/club/shop'))!.status()).toBe(404)
  for (const path of ['/dashboard/safeguarding', '/availability/00000000-0000-4000-8000-000000000000', '/selection/00000000-0000-4000-8000-000000000000']) {
    expect((await p.goto(path))!.status(), path).toBe(404)
  }
  await p.goto('/dashboard')
  await expect(p.getByRole('heading', { level: 1, name: 'My club' })).toBeVisible()
  await expect(p.locator('a[href^="/club/shop"], a[href^="/club/membership"]')).toHaveCount(0)
  await player.close()

  const guardian = await browser.newContext({ storageState: authFile('guardian') })
  const g = await guardian.newPage()
  await g.goto('/dashboard/family')
  await expect(g.getByTestId('feature-off-juniors')).toContainText('Junior profiles aren’t available.')
  await expect(g.getByRole('button', { name: '+ Add Child' })).toHaveCount(0)
  await guardian.close()
})

test('switching the shop back on shows on the next page load', async ({ browser }) => {
  await setFeatures({ matches: true, scoring: true, professional_scoring: false, analytics: false, shop: true, memberships: true, juniors: false, team_management: false, media: false })
  const ctx = await browser.newContext({ storageState: ANON_STATE })
  const page = await ctx.newPage()
  await page.goto('/')
  await page.goto('/club')
  await expect(page.getByRole('link', { name: /^Shop/ })).toBeVisible()
  expect((await page.goto('/club/shop'))!.status()).toBe(200)
  await ctx.close()
})
