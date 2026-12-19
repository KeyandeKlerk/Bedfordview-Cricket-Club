import { test, expect } from '@playwright/test'
import { latestAuthLink, uniqueEmail } from '../helpers/mail'
import { signInAs, tag } from '../helpers/db'
import { listPlayersAdmin } from '@/lib/db/people'
import { readFile } from 'node:fs/promises'

/**
 * register_confirm_and_create_profile: sign up on /register (privacy notice accepted), confirm through the link
 * mailed to the local mail catcher, land signed in on /dashboard, create an (inactive) player profile awaiting club
 * approval. Then POPIA self-service on /dashboard/privacy: the notice acceptance is on record, photo consent is
 * given, the data export holds the account, and the member deletes their account (wrong password refused first),
 * after which they cannot sign in.
 */
test('register → confirm email → create my player profile → privacy self-service → delete account', async ({ page }) => {
  test.setTimeout(120_000)
  const email = uniqueEmail('register')
  const last = `Newmember${tag()}`

  await page.goto('/register')
  await page.getByPlaceholder('Your full name').fill(`Robin ${last}`)
  await page.getByPlaceholder('you@example.com').fill(email)
  await page.getByPlaceholder('Min 10 characters').fill('E2e-Password-123')
  await page.getByPlaceholder('Repeat password').fill('E2e-Password-123')
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByText('Please confirm you have read the privacy notice.')).toBeVisible()
  await page.getByRole('checkbox').check()
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByText('Check your email')).toBeVisible()

  // Unconfirmed accounts cannot sign in yet.
  await page.goto('/login')
  await page.getByPlaceholder('you@example.com').fill(email)
  await page.getByPlaceholder('Your password').fill('E2e-Password-123')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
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
  await expect(page.locator('[data-profile-card="awaiting"]')).toContainText('Awaiting approval')

  // The coach sees the new profile as pending.
  const pending = await listPlayersAdmin(await signInAs('coach'), { status: 'pending' })
  expect(pending.map((p) => p.last_name)).toContain(last)

  // Reload: the awaiting state comes from the server, not just local component state.
  await page.reload()
  await expect(page.locator('[data-profile-card="awaiting"]')).toBeVisible()

  // Privacy & your data: the notice accepted at sign-up is recorded against the new profile.
  await page.goto('/dashboard/privacy')
  await expect(page.getByRole('checkbox', { name: 'Privacy notice' })).toBeChecked()
  const photos = page.getByRole('checkbox', { name: 'Photos' })
  await expect(photos).not.toBeChecked()
  await photos.check()
  await expect(photos).toBeChecked()
  await expect(photos).toBeEnabled()

  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download my data' }).click()])
  const exported = JSON.parse(await readFile((await download.path())!, 'utf8'))
  expect(exported.account.email).toBe(email)
  expect(exported.players[0].last_name).toBe(last)
  expect(exported.consents.map((c: { kind: string }) => c.kind).sort()).toEqual(['photo', 'privacy_notice'])

  // Delete the account: the password is re-checked.
  await page.getByLabel(`Password for ${email}`).fill('not-my-password')
  await page.getByRole('checkbox', { name: 'I understand this cannot be undone.' }).check()
  await page.getByRole('button', { name: 'Delete my account' }).click()
  await expect(page.getByText('That password is not correct.')).toBeVisible()
  await page.getByLabel(`Password for ${email}`).fill('E2e-Password-123')
  await page.getByRole('button', { name: 'Delete my account' }).click()
  await page.waitForURL(/\/\?account=deleted/)

  await page.goto('/login')
  await page.getByPlaceholder('you@example.com').fill(email)
  await page.getByPlaceholder('Your password').fill('E2e-Password-123')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByText('Invalid email or password.')).toBeVisible()
})
