import { test, expect } from '@playwright/test'
import { latestAppLink, uniqueEmail } from '../helpers/mail'
import { serviceDb } from '../helpers/db'
import { ANON_STATE } from '../helpers/personas'

/**
 * An admin invite (server-side, no PKCE) must land the invitee on /reset-password signed in. The invite email
 * (supabase/templates/invite.html) links to /auth/confirm with a token_hash, which the route verifies.
 */
test('admin invites a member; the emailed link signs them in to choose a password', async ({ page, browser }) => {
  const email = uniqueEmail('invitee')
  await page.goto('/admin/users')
  await page.getByLabel('Invite by email').fill(email)
  await page.getByRole('button', { name: 'Send invite' }).click()

  const link = await latestAppLink(email, /invited/i, '/auth/confirm?token_hash=')
  expect(link).toContain('type=invite')

  const ctx = await browser.newContext({ storageState: ANON_STATE })
  const invitee = await ctx.newPage()
  // The template builds the link from the stack's site_url; open its path on the server under test.
  const { pathname, search } = new URL(link)
  await invitee.goto(pathname + search)
  await expect(invitee).toHaveURL(/\/reset-password$/)
  await invitee.getByPlaceholder(/Min \d+ characters/).fill('Invitee-Pass-123!')
  await invitee.getByPlaceholder('Repeat password').fill('Invitee-Pass-123!')
  await invitee.getByRole('button', { name: 'Update Password' }).click()
  await expect(invitee.getByText('Your password has been updated.')).toBeVisible()
  await ctx.close()

  // Clean up the account this journey created.
  const { data } = await serviceDb().auth.admin.listUsers({ perPage: 1000 })
  const user = data.users.find((u) => u.email === email)
  if (user) await serviceDb().auth.admin.deleteUser(user.id)
})
