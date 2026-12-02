import { test, expect } from '@playwright/test'
import { latestAuthLink, uniqueEmail } from '../helpers/mail'
import { signInAs, tag } from '../helpers/db'
import { listPlayersAdmin } from '@/lib/db/people'

/**
 * register_confirm_and_create_profile: sign up on /register, confirm through the link mailed to the local mail
 * catcher, land signed in on /dashboard, create an (inactive) player profile awaiting club approval.
 */
test('register → confirm email → create my player profile (awaiting approval)', async ({ page }) => {
  const email = uniqueEmail('register')
  const last = `Newmember${tag()}`

  await page.goto('/register')
  await page.getByPlaceholder('Your full name').fill(`Robin ${last}`)
  await page.getByPlaceholder('you@example.com').fill(email)
  await page.getByPlaceholder('Min 10 characters').fill('E2e-Password-123')
  await page.getByPlaceholder('Repeat password').fill('E2e-Password-123')
  await page.getByRole('button', { name: 'Create Account' }).click()
  await expect(page.getByText('Check your email')).toBeVisible()

  // Unconfirmed accounts cannot sign in yet.
  await page.goto('/login')
  await page.getByPlaceholder('you@example.com').fill(email)
  await page.getByPlaceholder('Your password').fill('E2e-Password-123')
  await page.getByRole('button', { name: 'Sign In' }).click()
  await expect(page.getByText('Please confirm your email address before signing in.')).toBeVisible()

  const link = await latestAuthLink(email, /confirm/i)
  await page.goto(link)
  await page.waitForURL('**/dashboard')

  const card = page.locator('[data-profile-card="create"]')
  await expect(card).toBeVisible()
  const inputs = card.locator('input')
  await inputs.nth(0).fill('Robin')
  await inputs.nth(1).fill(last)
  await inputs.nth(2).fill('1990-05-17')
  await card.getByRole('button', { name: 'Create my player profile' }).click()
  await expect(page.locator('[data-profile-card="awaiting"]')).toContainText('Awaiting club approval')

  // The coach sees the new profile as pending.
  const pending = await listPlayersAdmin(await signInAs('coach'), { status: 'pending' })
  expect(pending.map((p) => p.last_name)).toContain(last)

  // Reload: the awaiting state comes from the server, not just local component state.
  await page.reload()
  await expect(page.locator('[data-profile-card="awaiting"]')).toBeVisible()
})
