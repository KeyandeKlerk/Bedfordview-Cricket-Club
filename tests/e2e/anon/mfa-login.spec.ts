import { test, expect, type Page } from '@playwright/test'
import { anonDb, serviceDb, signInAs, tag } from '../helpers/db'
import { totp } from '../helpers/totp'
import { grantRole } from '@/lib/db/people'
import { updateClubSettings } from '@/lib/db/club'

/**
 * With require_admin_mfa on, an admin who signs in with only a password has no admin capabilities
 * (my_capabilities() withholds them below aal2). Login must take them to the code screen, and the nav must still
 * offer Admin, or they look like a plain member with no way to step up.
 */
const PASSWORD = 'Mfa-Admin-Pass-123!'

async function freshAdmin(): Promise<{ id: string; email: string }> {
  const email = `mfa-${tag()}@local.test`
  const { data, error } = await serviceDb().auth.admin.createUser({ email, password: PASSWORD, email_confirm: true })
  if (error) throw error
  await grantRole(await signInAs('admin'), data.user.id, 'admin')
  return { id: data.user.id, email }
}

/** Enrols a verified TOTP factor the way /admin/mfa does; returns its secret. */
async function enrolTotp(email: string): Promise<string> {
  const db = anonDb()
  const { error: signInError } = await db.auth.signInWithPassword({ email, password: PASSWORD })
  if (signInError) throw signInError
  const { data, error } = await db.auth.mfa.enroll({ factorType: 'totp', friendlyName: `e2e ${tag()}` })
  if (error) throw error
  const { error: verifyError } = await db.auth.mfa.challengeAndVerify({ factorId: data.id, code: totp(data.totp.secret) })
  if (verifyError) throw verifyError
  await db.auth.signOut()
  return data.totp.secret
}

async function signIn(page: Page, email: string) {
  await page.goto('/login')
  await page.getByLabel('Email address').fill(email)
  await page.getByLabel('Password').fill(PASSWORD)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
}

test.describe('admin MFA at login', () => {
  // Wide enough for the full top bar: below 1401px a signed-in person's links are behind the menu button.
  test.use({ viewport: { width: 1440, height: 900 } })
  const created: string[] = []
  let withFactor: { id: string; email: string }
  let withoutFactor: { id: string; email: string }
  test.beforeAll(async () => {
    // Roles first: once MFA is required, the seeded admin (aal1) can no longer grant them.
    withFactor = await freshAdmin()
    withoutFactor = await freshAdmin()
    created.push(withFactor.id, withoutFactor.id)
    await updateClubSettings(serviceDb(), { require_admin_mfa: true })
  })
  test.afterAll(async () => {
    await updateClubSettings(serviceDb(), { require_admin_mfa: false })
    for (const id of created) await serviceDb().auth.admin.deleteUser(id)
  })

  test('an admin with an authenticator is asked for the code right after the password', async ({ page }) => {
    const admin = withFactor
    const secret = await enrolTotp(admin.email)

    // No ?next=: before the fix this landed on /dashboard as a plain member.
    await signIn(page, admin.email)
    await expect(page).toHaveURL(/\/admin\/mfa$/)
    await expect(page.getByText('Enter the 6-digit code from your authenticator app to continue.')).toBeVisible()
    // The next 30 s step, so the code differs from the one the enrolment just used.
    await page.getByLabel('Authentication Code').fill(totp(secret, Date.now() + 30_000))
    await page.getByRole('button', { name: 'Verify' }).click()
    await expect(page).toHaveURL(/\/admin$/)
    await page.getByRole('button', { name: /My club/ }).click() // the member's links, Admin among them
    await expect(page.getByRole('link', { name: 'Admin', exact: true }).first()).toBeVisible()
  })

  test('an admin without an authenticator sees Admin in the nav, which leads to set-up', async ({ page }) => {
    const admin = withoutFactor

    await signIn(page, admin.email)
    await expect(page).toHaveURL(/\/dashboard$/)
    await page.getByRole('button', { name: /My club/ }).click()
    await page.getByRole('link', { name: 'Admin', exact: true }).first().click()
    await expect(page).toHaveURL(/\/admin\/mfa/)
    await expect(page.getByText('Scan the QR code with an authenticator app, then enter the 6-digit code.')).toBeVisible()
  })

  test('a member with no role goes straight on and has no Admin link', async ({ page }) => {
    const email = `mfa-member-${tag()}@local.test`
    const { data, error } = await serviceDb().auth.admin.createUser({ email, password: PASSWORD, email_confirm: true })
    if (error) throw error
    created.push(data.user.id)

    await signIn(page, email)
    await expect(page).toHaveURL(/\/dashboard$/)
    await page.getByRole('button', { name: /My club/ }).click()
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Admin', exact: true })).toHaveCount(0)
  })
})
