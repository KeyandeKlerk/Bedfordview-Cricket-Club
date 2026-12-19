import { test, expect } from '@playwright/test'
import { serviceDb, signInAs, tag } from '../helpers/db'
import { uniqueEmail } from '../helpers/mail'
import { ANON_STATE } from '../helpers/personas'
import { createPlayer } from '@/lib/db/people'

/**
 * claims_review: a newly registered member claims an existing (fixture) player profile on /claim-profile; the admin
 * approves it in /admin/users; the member's profile is then linked. Uses its own player + account fixtures.
 */
test('member claims a profile → admin approves → profile linked', async ({ page, browser }) => {
  const last = `Claimable${tag()}`
  await createPlayer(await signInAs('coach'), { first_name: 'Casey', last_name: last, is_junior: false, is_active: true })
  const email = uniqueEmail('claim')
  const { error } = await serviceDb().auth.admin.createUser({ email, password: 'Claim-Password-123', email_confirm: true })
  if (error) throw error

  const memberCtx = await browser.newContext({ storageState: ANON_STATE })
  const member = await memberCtx.newPage()
  await member.goto('/login?next=/claim-profile')
  await member.getByPlaceholder('you@example.com').fill(email)
  await member.getByPlaceholder('Your password').fill('Claim-Password-123')
  await member.getByRole('button', { name: 'Sign in', exact: true }).click()
  await member.waitForURL('**/claim-profile')

  await member.getByPlaceholder('Search by name…').fill(last)
  await member.locator('.cl-card', { hasText: last }).click()
  await member.getByRole('button', { name: 'Submit Claim' }).click()
  await expect(member.getByText('Claim Submitted')).toBeVisible()
  await member.reload()
  await expect(member.getByText('Claim Pending Approval')).toBeVisible()

  // Admin (this project's persona) reviews.
  await page.goto('/admin/users')
  const row = page.getByTestId('claim-row').filter({ hasText: last })
  await expect(row).toContainText(email)
  await row.getByRole('button', { name: 'Approve' }).click()
  await expect(row).toHaveCount(0)

  await member.reload()
  await expect(member.getByText('Profile Already Linked')).toBeVisible()
  await memberCtx.close()
})
