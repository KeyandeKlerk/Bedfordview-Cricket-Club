import { test, expect } from '@playwright/test'
import { tag } from '../helpers/db'
import { uniqueEmail } from '../helpers/mail'
import { authFile } from '../helpers/personas'

/**
 * contact_form_reaches_admin_enquiries: an anonymous visitor sends the contact form (submit_enquiry anon RPC);
 * the admin sees it under New in /admin/enquiries and marks it handled.
 */
test('anon contact form → admin enquiries → mark handled', async ({ page, browser }) => {
  const subject = `E2E enquiry ${tag()}`
  const email = uniqueEmail('contact')

  await page.goto('/club/contact')
  await page.getByPlaceholder('Your name').fill('Visitor Person')
  await page.getByPlaceholder('your@email.com').fill(email)
  await page.getByPlaceholder('What is this about?').fill(subject)
  await page.getByPlaceholder('What would you like to say?').fill('Do you have nets on Tuesday evenings?')
  await page.getByRole('button', { name: 'Send Message' }).click()
  await expect(page.getByText("Thanks! We'll be in touch soon.")).toBeVisible()

  const adminCtx = await browser.newContext({ storageState: authFile('admin') })
  const admin = await adminCtx.newPage()
  await admin.goto('/admin/enquiries')
  const card = admin.getByTestId('enquiry').filter({ hasText: subject })
  await expect(card).toContainText('Visitor Person')
  await expect(card).toContainText(email)
  await expect(card).toContainText('Do you have nets on Tuesday evenings?')
  await card.getByRole('button', { name: 'Mark handled' }).click()
  await expect(card).toHaveCount(0) // leaves the New list
  await admin.getByRole('button', { name: 'Handled', exact: true }).click()
  await expect(admin.getByTestId('enquiry').filter({ hasText: subject })).toContainText('handled')
  await adminCtx.close()
})
