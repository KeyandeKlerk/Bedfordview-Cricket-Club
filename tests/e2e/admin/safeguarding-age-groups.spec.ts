import { test, expect } from '@playwright/test'
import { serviceDb, signInAs, tag, userIdOf } from '../helpers/db'
import { authFile } from '../helpers/personas'
import { createJuniorCompetition, createMatch } from '../helpers/cricket'
import { updateClubSettings, updateCompetition } from '@/lib/db/club'

/**
 * P4-15. An admin records a safeguarding check for the coach, who sees their own standing; with the club rule on the
 * coach gets a warning on a junior selection page, where each player's age group shows and an over-age pick is flagged.
 */
test.describe.configure({ mode: 'serial' })

const run = tag()
const playerIds: string[] = []
let coachId = ''
// Half a year past a birthday, so the age on any cutoff date within a few months of today is the same whole number.
const dobYearsAgo = (years: number) => {
  const d = new Date(); d.setFullYear(d.getFullYear() - years); d.setMonth(d.getMonth() - 6); return d.toISOString().slice(0, 10)
}

test.beforeAll(async () => {
  coachId = await userIdOf('coach@local.test')
})

test.afterAll(async () => {
  const svc = serviceDb()
  await svc.from('safeguarding_checks').delete().eq('subject_user_id', coachId)
  if (playerIds.length) await svc.from('players').delete().in('id', playerIds)
  await updateClubSettings(await signInAs('admin'), { require_safeguarding_for_junior_coaching: false })
})

test('admin records a check; the coach sees their own standing', async ({ page, browser }) => {
  await page.goto('/admin/safeguarding')
  const card = page.getByTestId('sg-subject').filter({ hasText: 'coach@local.test' })
  await expect(card).toBeVisible()
  await expect(card.getByTestId('sg-status').first()).toHaveText('Missing')
  await card.getByRole('button', { name: 'Record check' }).click()
  const dialog = page.getByRole('dialog', { name: 'Record safeguarding check' })
  await dialog.getByLabel('Check').selectOption('nrso')
  await dialog.getByLabel(/Reference/).fill(`NRSO-${run}`)
  const soon = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10)
  await dialog.getByLabel(/Expires/).fill(soon)
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(card.getByText(`NRSO-${run}`)).toBeVisible()
  await expect(card.getByTestId('sg-status').filter({ hasText: 'Expiring soon' }).first()).toBeVisible()

  const ctx = await browser.newContext({ storageState: authFile('coach') })
  const coach = await ctx.newPage()
  await coach.goto('/dashboard/safeguarding')
  await expect(coach.getByTestId('my-checks').getByText(`NRSO-${run}`)).toBeVisible()
  await expect(coach.getByTestId('my-checks').getByText('Child Protection Register')).toBeVisible()
  await coach.goto('/admin/safeguarding')
  await expect(coach.getByText('404')).toBeVisible()
  await ctx.close()
})

test('selection shows age groups, flags an over-age pick and warns a coach without clear checks', async ({ browser }) => {
  const admin = await signInAs('admin')
  await updateClubSettings(admin, { require_safeguarding_for_junior_coaching: true })
  const compId = await createJuniorCompetition(`E2E U11 ${run}`)
  await updateCompetition(admin, compId, { age_group: 'U11' })
  const match = await createMatch({ competitionId: compId, xiSize: 2, inDays: 9 })

  const svc = serviceDb()
  const mk = async (last: string, years: number | null) => {
    const { data, error } = await svc.from('players').insert({ first_name: 'Kid', last_name: last, is_junior: true, is_active: true }).select('id').single()
    if (error) throw error
    playerIds.push(data.id)
    if (years !== null) await svc.from('player_private').update({ date_of_birth: dobYearsAgo(years) }).eq('player_id', data.id)
  }
  await mk(`Young${run}`, 10)
  await mk(`Old${run}`, 14)
  await mk(`NoDob${run}`, null)

  const ctx = await browser.newContext({ storageState: authFile('coach') })
  const page = await ctx.newPage()
  await page.goto(`/admin/matches/${match.id}/select`)
  await expect(page.getByTestId('safeguarding-warning')).toBeVisible()
  const row = (last: string) => page.locator('.sx-player-row', { hasText: last })
  await expect(row(`Young${run}`).getByTestId('age-group')).toHaveText('U11')
  await expect(row(`Old${run}`).getByTestId('age-group')).toHaveText('U15')
  await expect(row(`NoDob${run}`).getByTestId('no-dob')).toBeVisible()
  await expect(page.getByTestId('over-age')).toHaveCount(0)
  await row(`Old${run}`).click()
  await expect(page.getByTestId('over-age')).toContainText('older than this competition')
  // filter by age group
  await page.getByLabel('Filter by age group').selectOption('U11')
  await expect(page.locator('.sx-player-row', { hasText: `Young${run}` })).toBeVisible()
  await expect(page.locator('.sx-player-row', { hasText: `NoDob${run}` })).toHaveCount(0)
  await ctx.close()
})

test('the admin players list shows age groups and filters by them', async ({ page }) => {
  await page.goto('/admin/players')
  const row = page.getByTestId('player-row').filter({ hasText: `Young${run}` })
  await expect(row.getByTestId('age-group')).toHaveText('U11')
  const noDob = page.getByTestId('player-row').filter({ hasText: `NoDob${run}` })
  await expect(noDob.getByTestId('age-group')).toHaveCount(0)
  await noDob.getByRole('button', { name: /edit/i }).click()
  await page.getByLabel(/Date of birth/).fill(dobYearsAgo(12))
  await page.getByRole('button', { name: /^save/i }).click()
  await expect(noDob.getByTestId('age-group')).toHaveText('U13')
  await page.getByLabel('Filter by age group').selectOption('U11')
  await expect(page.getByTestId('player-row').filter({ hasText: `Old${run}` })).toHaveCount(0)
})
