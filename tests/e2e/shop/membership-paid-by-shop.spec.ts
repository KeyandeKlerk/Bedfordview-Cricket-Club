import { test, expect } from '@playwright/test'
import { anonDb, serviceDb, signInAs, tag } from '../helpers/db'
import { uniqueEmail } from '../helpers/mail'
import { ANON_STATE } from '../helpers/personas'
import { createMyPlayer, setPlayerActive } from '@/lib/db/people'

/**
 * member_membership_paid_by_shop: a fresh member (own confirmed account + player profile, activated by the coach)
 * orders the Senior Membership for themself (member order, no guest token) and sees the EFT details; shop staff
 * (this project's persona) mark it paid in /admin/orders — mark_order_paid activates the membership — and the
 * member's membership page then shows the active membership. Self-contained: re-runnable without a db reset.
 */
test('member orders membership → shop marks paid → membership active', async ({ page, browser }) => {
  const email = uniqueEmail('member')
  const password = 'Member-Password-123'
  const last = `Member${tag()}`
  const { error } = await serviceDb().auth.admin.createUser({ email, password, email_confirm: true })
  if (error) throw error
  const memberDb = anonDb()
  const { error: signInError } = await memberDb.auth.signInWithPassword({ email, password })
  if (signInError) throw signInError
  const playerId = await createMyPlayer(memberDb, { first_name: 'Morgan', last_name: last, date_of_birth: '1992-03-14' })
  await setPlayerActive(await signInAs('coach'), playerId, true)

  const memberCtx = await browser.newContext({ storageState: ANON_STATE })
  const member = await memberCtx.newPage()
  await member.goto('/login?next=/club/membership')
  await member.getByPlaceholder('you@example.com').fill(email)
  await member.getByPlaceholder('Your password').fill(password)
  await member.getByRole('button', { name: 'Sign in', exact: true }).click()
  await member.waitForURL('**/club/membership')

  await member.getByRole('button', { name: 'Join', exact: true }).click()
  const form = member.locator('form.mem-join-form')
  await expect(form.locator('select')).toContainText('Morgan') // the buyer is the member's own profile
  await form.getByPlaceholder('Your full name').fill(`Morgan ${last}`)
  await form.getByPlaceholder('your@email.com').fill(email)
  await form.getByRole('button', { name: /^Continue ·/ }).click()

  await member.waitForURL(/\/membership\/order\//)
  const ref = (await member.getByTestId('order-reference').textContent())!.trim()
  expect(ref).toMatch(/^LDCC/)
  await expect(member.locator('.bank-card')).toContainText('Sample Bank')

  // Shop staff mark it paid.
  await page.goto('/admin/orders')
  const row = page.locator('tr', { hasText: ref })
  await expect(row).toContainText('Pending payment')
  await row.getByRole('button', { name: 'Mark Paid' }).click()
  await row.getByPlaceholder('e.g. EFT ref').fill(`EFT-${ref}`)
  await row.getByRole('button', { name: 'Confirm paid' }).click()
  await expect(row).toContainText('Paid')
  await expect(row).not.toContainText('Pending payment')

  await member.goto('/club/membership')
  await expect(member.getByText('You have an active membership')).toBeVisible()
  await memberCtx.close()
})
