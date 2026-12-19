import { test, expect } from '@playwright/test'
import { latestAuthLink, uniqueEmail } from '../helpers/mail'
import { serviceDb } from '../helpers/db'

/**
 * password_reset_via_inbucket: request a reset on /forgot-password, follow the mailed recovery link to
 * /reset-password, set a new password, then sign in with it (and not with the old one).
 * Uses a fresh confirmed account so the seeded personas' passwords never change.
 */
test('forgot password → mailed link → new password works', async ({ page, context }) => {
  const email = uniqueEmail('reset')
  const { error } = await serviceDb().auth.admin.createUser({ email, password: 'Old-Password-123', email_confirm: true })
  if (error) throw error

  await page.goto('/forgot-password')
  await page.getByPlaceholder('you@example.com').fill(email)
  await page.getByRole('button', { name: /send|reset/i }).click()
  await expect(page.getByText(/we've sent a link to reset your password/i)).toBeVisible()

  const link = await latestAuthLink(email, /reset/i)
  await page.goto(link)
  await page.waitForURL('**/reset-password')
  await page.getByPlaceholder('Min 10 characters').fill('New-Password-456')
  await page.getByPlaceholder('Repeat password').fill('New-Password-456')
  await page.getByRole('button', { name: /update|save|set|reset/i }).click()
  await expect(page.getByText('Your password has been updated.')).toBeVisible()

  // Fresh browser state: the old password fails, the new one signs in.
  await context.clearCookies()
  await page.goto('/login')
  await page.getByPlaceholder('you@example.com').fill(email)
  await page.getByPlaceholder('Your password').fill('Old-Password-123')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByText('Invalid email or password.')).toBeVisible()
  await page.getByPlaceholder('Your password').fill('New-Password-456')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.waitForURL('**/dashboard')
})
