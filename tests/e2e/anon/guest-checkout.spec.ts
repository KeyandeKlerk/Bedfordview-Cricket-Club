import { test, expect } from '@playwright/test'
import { latestMailText, uniqueEmail } from '../helpers/mail'
import { authFile } from '../helpers/personas'

/**
 * guest_checkout_token_page_shows_bank: an anonymous visitor buys a shirt; create_order (anon RPC) returns a guest
 * token and the /order?token= page (get_order_by_token) shows the reference, items and the club's EFT bank
 * details. An unknown token shows "not found". The shop persona sees the order in /admin/orders. The order
 * confirmation email (outbox → email-dispatch cron → Mailpit) carries the reference, EFT details and the order link.
 */
test('guest buys a shirt → token page shows reference and bank details', async ({ page, browser }) => {
  test.setTimeout(150_000)
  const email = uniqueEmail('guest')

  await page.goto('/club/shop')
  await page.locator('.size-pill', { hasText: /^M$/ }).click()
  await page.getByRole('button', { name: 'Add to cart' }).click()
  await page.getByRole('button', { name: /Checkout/ }).first().click()
  await expect(page.getByText('Complete your order')).toBeVisible()

  await page.getByPlaceholder('Your full name').fill('Guest Buyer')
  await page.getByPlaceholder('your@email.com').fill(email)
  await page.getByPlaceholder('082 000 0000').fill('0820000000')
  await page.getByPlaceholder('123 Main Road').fill('1 Test Street')
  await page.getByPlaceholder('Suburb or city').fill('Sampletown')
  await page.locator('form select').last().selectOption('Gauteng')
  await page.getByPlaceholder('2007').fill('2000')
  await page.getByRole('button', { name: /Place order/ }).click()

  await page.waitForURL(/\/order\?token=/)
  const reference = page.getByTestId('order-reference')
  await expect(reference).toHaveText(/^LDCC/)
  const ref = (await reference.textContent())!.trim()
  const bank = page.locator('.bank-card')
  await expect(bank).toContainText('Sample Bank')
  await expect(bank).toContainText('Local Dev Cricket Club')
  await expect(bank).toContainText('1234567890')
  await expect(bank).toContainText('250655')
  await expect(page.locator('body')).toContainText('Club Playing Shirt')

  // The token is the only key: a wrong one reveals nothing.
  await page.goto('/order?token=not-a-real-token')
  await expect(page.getByText("We couldn't find that order")).toBeVisible()

  // Shop staff see the pending guest order.
  const shopCtx = await browser.newContext({ storageState: authFile('shop') })
  const shop = await shopCtx.newPage()
  await shop.goto('/admin/orders')
  await expect(shop.locator('body')).toContainText(ref)
  await shopCtx.close()

  // Confirmation email: reference, bank details, and the private link that opens the same order.
  const mail = await latestMailText(email, new RegExp(`Order ${ref} received`))
  expect(mail).toContain(`using ${ref} as the reference`)
  expect(mail).toContain('Account number: 1234567890')
  const link = mail.match(/https?:\/\/[^\s]+(\/order\?token=[A-Za-z0-9_-]+)/)
  expect(link).not.toBeNull()
  await page.goto(link![1])
  await expect(page.getByTestId('order-reference')).toHaveText(ref)
})
