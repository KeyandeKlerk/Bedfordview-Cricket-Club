import { expect, test } from '@playwright/test'
import { createTeam, listSeasons, updateClubSettings } from '@/lib/db/club'
import { saveSquad } from '@/lib/db/squads'
import { createMatch, squadIds } from '../helpers/cricket'
import { authFile } from '../helpers/personas'
import { signInAs, tag } from '../helpers/db'

/**
 * Team coaches (roadmap 2.4): the admin limits coaches to their own teams and gives the coach one. The coach then works
 * with that team only, and the admin's other screens are unchanged. The setting is turned off again afterwards.
 */
test.afterEach(async () => {
  await updateClubSettings(await signInAs('admin'), { limit_coaches_to_teams: false })
})

test('a club limits its coaches to their own teams', async ({ page, browser }) => {
  const t = tag()
  const admin = await signInAs('admin')
  const make = (name: string) => createTeam(admin, { name: `${name} ${t}`, short_name: null, category: 'senior', age_group: null, is_active: true })
  const mine = await make('Mine')
  const other = await make('Other')
  const matches = { mine: await createMatch({ inDays: 14, teamId: mine.id }), other: await createMatch({ inDays: 14, teamId: other.id }) }
  const ids = await squadIds()
  const season = (await listSeasons(admin)).find(s => s.is_active)!
  await saveSquad(admin, other.id, season.id, [ids.Alex], [])

  // The admin turns it on; the Teams page names the coach who now has no team.
  await page.goto('/admin/settings')
  await page.getByRole('checkbox', { name: 'Coaches work with their own teams only' }).check()
  await page.getByRole('button', { name: /^Save/ }).click()
  await expect(page.getByText(/saved/i).first()).toBeVisible()

  const coach = await (await browser.newContext({ storageState: authFile('coach') })).newPage()
  await coach.goto('/admin/squads')
  await expect(coach.getByTestId('no-team-yet')).toBeVisible()

  await page.setViewportSize({ width: 375, height: 700 })
  await page.goto('/admin/teams')
  await expect(page.getByTestId('coaches-without-team')).toBeVisible()
  await page.getByRole('button', { name: `Coaches of ${mine.name}` }).click()
  await page.getByRole('group', { name: `Coaches of ${mine.name}` }).getByRole('checkbox').first().check()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
  await page.getByRole('button', { name: 'Save coaches' }).click()
  await expect(page.getByTestId('team-coaches')).toBeVisible()
  await expect(page.getByTestId('coaches-without-team')).toHaveCount(0)

  // The coach is offered that team only: squads, a new match, a request.
  await coach.goto(`/admin/squads?team=${other.id}`)
  await expect(coach.getByRole('combobox', { name: 'Team' }).getByRole('option')).toHaveText([mine.name])
  await coach.goto('/admin/matches/new')
  await expect(coach.getByLabel('Team *').getByRole('option')).toHaveText(['Select team...', `${mine.name} (senior)`])
  await coach.goto('/admin/availability')
  await coach.getByRole('button', { name: '+ New Window' }).click()
  await expect(coach.getByRole('checkbox', { name: mine.name, exact: true })).toBeChecked()
  await expect(coach.getByRole('radio', { name: 'Everyone' })).toHaveCount(0)
  await expect(coach.getByText(other.name)).toHaveCount(0)

  // Another team's side can be looked at, not changed; another team's player has no Edit.
  await coach.goto(`/admin/matches/${matches.other.id}/select`)
  await expect(coach.getByTestId('other-team')).toBeVisible()
  await expect(coach.getByRole('button', { name: 'Save', exact: true })).toBeDisabled()
  await coach.goto('/admin/players')
  const row = coach.getByTestId('player-row').filter({ hasText: 'Alex Adams' })
  await expect(row).toContainText('Another team’s player')
  await expect(row.getByRole('button', { name: 'Edit' })).toHaveCount(0)

  // Their own side works as before, with any player.
  await coach.goto(`/admin/matches/${matches.mine.id}/select`)
  await coach.locator('.sx-player-row').filter({ hasText: 'Alex Adams' }).click()
  await coach.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(coach.getByText('Selection saved')).toBeVisible()
})
