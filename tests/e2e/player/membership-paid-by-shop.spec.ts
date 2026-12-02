import { test, expect } from '@playwright/test'
import { authFile } from '../helpers/personas'

/**
 * member_membership_paid_by_shop: the player orders the Senior Membership for themself (member order, no guest
 * token) and sees the EFT details; shop staff mark it paid in /admin/orders (mark_order_paid activates the
 * membership); the player's shop page then shows the active membership.
 * Assumes a fresh `npm run db:reset` (the seeded player starts without a membership).
 */
test('member orders membership → shop marks paid → membership active', async ({ page, browser }) => {
  await page.goto('/shop')
  await page.getByRole('button', { name: 'Join Now →' }).click()
  const form = page.locator('form.mem-join-form')
  await expect(form.locator('select')).toContainText('Pat') // the buyer is the player's own profile
  await form.getByPlaceholder('Your full name').fill('Pat Player')
  await form.getByPlaceholder('your@email.com').fill('player@local.test')
  await form.getByRole('button', { name: /Proceed/ }).click()

  await page.waitForURL(/\/membership\/order\//)
  const ref = (await page.getByTestId('order-reference').textContent())!.trim()
  expect(ref).toMatch(/^LDCC/)
  await expect(page.locator('.bank-card')).toContainText('Sample Bank')

  const shopCtx = await browser.newContext({ storageState: authFile('shop') })
  const shop = await shopCtx.newPage()
  await shop.goto('/admin/orders')
  const row = shop.locator('tr', { hasText: ref })
  await expect(row).toContainText('Pending payment')
  await row.getByRole('button', { name: 'Mark Paid' }).click()
  await row.getByPlaceholder('e.g. EFT ref').fill(`EFT-${ref}`)
  await row.getByRole('button', { name: 'Confirm paid' }).click()
  await expect(row).toContainText('Paid')
  await expect(row).not.toContainText('Pending payment')
  await shopCtx.close()

  await page.goto('/shop')
  await expect(page.getByText('You have an active membership')).toBeVisible()
})
