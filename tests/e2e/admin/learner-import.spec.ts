import { test, expect } from '@playwright/test'
import { serviceDb, tag, userIdOf } from '../helpers/db'
import { ANON_STATE } from '../helpers/personas'
import { latestAuthLink, latestMailText, uniqueEmail } from '../helpers/mail'

/** Roadmap 3.3: an admin pastes a sheet, the guardian signs up from the email and agrees, and only then is the child named. */
const t = tag()
const guardian = uniqueEmail('mum')
const first = `Thabo${t}`
const surname = `Import${t}`
let teamId = ''

test.beforeAll(async () => {
  const { data, error } = await serviceDb().from('teams').insert({ name: `U13 ${t}`, category: 'junior' }).select('id').single()
  if (error) throw error
  teamId = data.id
})
test.afterAll(async () => {
  const db = serviceDb()
  await db.from('players').delete().eq('last_name', surname)
  await db.from('teams').delete().eq('id', teamId)
  const id = await userIdOf(guardian).catch(() => null)
  if (id) await db.auth.admin.deleteUser(id)
})

test('import, email, consent: the child is named only after the guardian agrees', async ({ page, browser }) => {
  test.setTimeout(180_000) // two emails, one of them sent by the every-minute cron
  await page.goto('/admin/players')
  await page.getByRole('link', { name: 'Import', exact: true }).click()
  await page.getByLabel(/paste them here/).fill(
    `First name\tSurname\tDate of birth\tTeam\tGuardian email\n${first}\t${surname}\t5/3/2015\tU13 ${t}\t${guardian}\nLerato\t${surname}\t2016-01-31\t\t\n`)
  await expect(page.getByText('5 March 2015')).toBeVisible()
  await page.getByRole('button', { name: 'Import 2 rows' }).click()
  await expect(page.getByRole('status')).toContainText('1 guardian invitation recorded, 1 email sent')
  await page.getByRole('link', { name: 'See who still has to agree' }).click()
  await expect(page.getByRole('listitem', { name: `${first} ${surname}` })).toContainText(guardian)
  await expect(page.getByRole('listitem', { name: `Lerato ${surname}` })).toContainText('No address')

  const { data } = await serviceDb().from('team_players').select('player:players(first_name)').eq('team_id', teamId)
  expect(data).toEqual([{ player: { first_name: first } }])

  const ctx = await browser.newContext({ storageState: ANON_STATE })
  const visitor = await ctx.newPage()
  await visitor.goto('/players')
  await expect(visitor.locator('h1').first()).toBeVisible()
  await expect(visitor.getByText(first)).toHaveCount(0)

  const invite = await latestMailText(guardian, /please confirm Thabo/)
  expect(invite).toContain('/dashboard/family')
  expect(invite).not.toContain(surname)

  await visitor.goto('/register')
  await visitor.getByPlaceholder('Your full name').fill('Nomsa Import')
  await visitor.getByPlaceholder('you@example.com').fill(guardian)
  await visitor.getByPlaceholder('Min 10 characters').fill('E2e-Password-123')
  await visitor.getByPlaceholder('Repeat password').fill('E2e-Password-123')
  await visitor.getByRole('checkbox').check()
  await visitor.getByRole('button', { name: 'Create account' }).click()
  await expect(visitor.getByText('Check your email')).toBeVisible()
  await visitor.goto(await latestAuthLink(guardian, /confirm your|confirm.*(sign|email)/i))
  await visitor.waitForURL('**/dashboard')
  await visitor.goto('/dashboard/family')
  const card = visitor.getByRole('group', { name: `${first} I.` })
  await card.getByRole('checkbox').check()
  await card.getByRole('button', { name: 'I agree' }).click()
  await expect(visitor.getByRole('status')).toContainText(`${first} I. is confirmed`)
  await expect(visitor.getByText(`${first} ${surname}`)).toBeVisible()
  await ctx.close()

  const other = await browser.newContext({ storageState: ANON_STATE })
  const after = await other.newPage()
  await after.goto('/players')
  // The seeded site shows juniors as first name and initial; Lerato still waits.
  await expect(after.getByText(`${first} I.`).first()).toBeVisible()
  await expect(after.getByText('Lerato I.')).toHaveCount(0)
  await other.close()
  await page.reload()
  await expect(page.getByRole('listitem', { name: `${first} ${surname}` })).toHaveCount(0)
})
