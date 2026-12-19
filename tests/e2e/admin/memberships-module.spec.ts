import { test, expect } from '@playwright/test'
import { serviceDb, signInAs } from '../helpers/db'
import { createMatch } from '../helpers/cricket'
import { ANON_STATE, authFile } from '../helpers/personas'
import { updateClubSettings } from '@/lib/db/club'
import type { Json } from '@/lib/database.types'

/**
 * Roadmap 1.2: memberships and the kit shop are separate switches on one page. Memberships only: the menu says
 * Membership, no kit is offered and a player can join. Shop only: kit sells, memberships are not offered anywhere and
 * "membership required for selection" does nothing. Entitlements and settings are restored afterwards.
 */
test.describe.configure({ mode: 'serial' })

let original: NonNullable<Json> = {}
const setFeatures = async (features: NonNullable<Json>) => {
  const { error } = await serviceDb().from('club_entitlements').update({ features }).not('id', 'is', null)
  if (error) throw error
}
const all = { matches: true, scoring: true, professional_scoring: true, analytics: true, shop: true, memberships: true, juniors: true, team_management: true, media: true }

test.beforeAll(async () => {
  const { data, error } = await serviceDb().from('club_entitlements').select('features').single()
  if (error) throw error
  original = data.features ?? {}
})
test.afterAll(async () => {
  await setFeatures(original)
  await updateClubSettings(await signInAs('admin'), { require_membership_for_selection: false })
})

test('memberships only: a Membership page without kit, where a player joins', async ({ page, browser }) => {
  await setFeatures({ ...all, shop: false })
  const anon = await browser.newContext({ storageState: ANON_STATE })
  const a = await anon.newPage()
  await a.goto('/club')
  await expect(a.getByRole('link', { name: /^Shop/ })).toHaveCount(0)
  await a.getByRole('link', { name: /^Membership/ }).click()
  await expect(a.getByRole('heading', { name: 'Membership', level: 1 })).toBeVisible()
  await expect(a.getByText('Senior Membership', { exact: true })).toBeVisible()
  await expect(a.getByText('Playing kit', { exact: true })).toHaveCount(0)
  await anon.close()

  const ctx = await browser.newContext({ storageState: authFile('player') })
  const p = await ctx.newPage()
  await p.goto('/dashboard')
  await p.getByRole('link', { name: /Join this season/ }).click()
  await p.getByRole('button', { name: 'Join', exact: true }).first().click()
  await p.getByRole('button', { name: /^Continue ·/ }).click()
  await p.waitForURL(/\/membership\/order\//)
  const ref = (await p.getByTestId('order-reference').textContent())!.trim()
  await ctx.close()

  await page.goto('/admin/products')
  await expect(page.getByText('Membership Tiers')).toBeVisible()
  await expect(page.getByText('Playing Kit')).toHaveCount(0)
  // Cancelled again, so the player has no pending membership for later journeys.
  await page.goto('/admin/orders')
  await expect(page.locator('tr:has(.ord-ref)', { hasText: ref })).toBeVisible()
  const shop = await signInAs('shop')
  const { data } = await shop.from('orders').select('id').eq('reference', ref).single()
  await shop.rpc('cancel_order', { order_id: data!.id, reason: 'e2e' })
})

test('shop only: kit sells, memberships are not offered, and the selection rule does nothing', async ({ page, browser }) => {
  await updateClubSettings(await signInAs('admin'), { require_membership_for_selection: true })
  const match = await createMatch({ xiSize: 2, inDays: 8 })
  const coachCtx = await browser.newContext({ storageState: authFile('coach') })
  const coach = await coachCtx.newPage()
  const pick = async () => {
    await coach.goto(`/admin/matches/${match.id}/select`)
    await coach.locator('.sx-player-row').first().click()
  }
  await setFeatures(all)
  await pick()
  await expect(coach.getByText('Override reason (no active membership)').first()).toBeVisible()
  await setFeatures({ ...all, memberships: false })
  await pick()
  await expect(coach.locator('.sx-player-row.selected')).toHaveCount(1)
  await expect(coach.getByText('Override reason (no active membership)')).toHaveCount(0)
  await expect(coach.getByText('No membership')).toHaveCount(0)
  await coachCtx.close()

  const ctx = await browser.newContext({ storageState: authFile('player') })
  const p = await ctx.newPage()
  await p.goto('/club/shop')
  await expect(p.getByText('Club Playing Shirt')).toBeVisible()
  await expect(p.getByText('Senior Membership')).toHaveCount(0)
  expect((await p.goto('/club/membership'))!.status()).toBe(404)
  await p.goto('/dashboard')
  await expect(p.getByRole('heading', { level: 1, name: 'My club' })).toBeVisible()
  await expect(p.getByRole('link', { name: /Join this season/ })).toHaveCount(0)
  await ctx.close()

  await page.goto('/admin/memberships')
  await expect(page.getByTestId('feature-off-memberships')).toBeVisible()
  await page.goto('/admin/settings')
  await expect(page.getByLabel(/Require an active membership for selection/)).toBeDisabled()
})
