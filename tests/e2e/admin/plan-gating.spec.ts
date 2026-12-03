import { test, expect } from '@playwright/test'
import { serviceDb } from '../helpers/db'
import { authFile } from '../helpers/personas'
import type { Json } from '@/lib/database.types'

/**
 * P3-4: with plan features off (operator-only, set with the service role and restored afterwards) staff are told
 * it is a plan matter, members see a neutral line with no plan language, and gated controls are not offered.
 */
test.describe.configure({ mode: 'serial' })

let original: NonNullable<Json> = {}

test.beforeAll(async () => {
  const { data, error } = await serviceDb().from('club_entitlements').select('features').single()
  if (error) throw error
  original = data.features ?? {}
  const off = { professional_scoring: false, analytics: false, shop: false, juniors: false }
  const { error: e2 } = await serviceDb().from('club_entitlements').update({ features: off }).not('id', 'is', null)
  if (e2) throw e2
})

test.afterAll(async () => {
  const { error } = await serviceDb().from('club_entitlements').update({ features: original }).not('id', 'is', null)
  if (error) throw error
})

test('admin: analytics and shop pages explain the plan; settings lists every feature off', async ({ page }) => {
  await page.goto('/analytics')
  await expect(page.getByTestId('feature-off-analytics')).toContainText('Analytics isn’t on your club’s plan')
  await page.goto('/shop')
  await expect(page.getByTestId('feature-off-shop')).toContainText('isn’t on your club’s plan')
  await page.goto('/admin/settings')
  const plan = page.getByTestId('entitlements')
  for (const f of ['professional_scoring', 'analytics', 'shop', 'juniors']) {
    await expect(plan.locator(`[data-feature="${f}"]`)).toContainText('Off')
  }
})

test('coach: professional scoring is not offered when creating a match', async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: authFile('coach') })
  const page = await ctx.newPage()
  await page.goto('/admin/matches/new')
  await expect(page.getByRole('button', { name: 'Professional' })).toBeDisabled()
  await expect(page.getByTestId('feature-off-professional_scoring')).toContainText('Ask a club admin to add it.')
  await ctx.close()
})

test('members: neutral copy, no plan language; guardians cannot start adding a child', async ({ browser }) => {
  const player = await browser.newContext({ storageState: authFile('player') })
  const p = await player.newPage()
  await p.goto('/shop')
  const shop = p.getByTestId('feature-off-shop')
  await expect(shop).toContainText('The shop isn’t available')
  await expect(shop).not.toContainText(/plan|upgrade|provider/i)
  await player.close()

  const guardian = await browser.newContext({ storageState: authFile('guardian') })
  const g = await guardian.newPage()
  await g.goto('/dashboard/family')
  await expect(g.getByTestId('feature-off-juniors')).toContainText('Junior profiles aren’t available at this club.')
  await expect(g.getByRole('button', { name: '+ Add Child' })).toHaveCount(0)
  await guardian.close()
})
