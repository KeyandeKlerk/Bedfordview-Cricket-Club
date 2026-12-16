import { expect, test } from '@playwright/test'
import { createTeam } from '@/lib/db/club'
import { ANON_STATE, authFile } from '../helpers/personas'
import { createMatch } from '../helpers/cricket'
import { signInAs, tag } from '../helpers/db'
import { setMatchesWindow, listWindows } from '@/lib/db/availability'

/**
 * Squads (roadmap 2.2): a coach sets a team's squad and asks only that team for availability; a junior added to the squad
 * of a senior team is asked too, can be picked, and is still shown to the public the way juniors are.
 */
test('a squad is asked for availability, a junior plays up, visitors see the junior name rule', async ({ browser }) => {
  const t = tag()
  const title = `Squad only ${t}`
  const team = await createTeam(await signInAs('admin'), { name: `Sat ${t}`, short_name: null, category: 'senior', age_group: null, is_active: true })
  const match = await createMatch({ inDays: 12, teamId: team.id })
  const open = async (state: Parameters<typeof browser.newContext>[0]) => (await browser.newContext(state)).newPage()
  const coach = await open({ storageState: authFile('coach') })
  const player = await open({ storageState: authFile('player') })
  const guardian = await open({ storageState: authFile('guardian') })
  const visitor = await open({ storageState: ANON_STATE })

  // The coach puts Pat in the squad; on a phone nothing runs off the side.
  await coach.setViewportSize({ width: 375, height: 700 })
  await coach.goto(`/admin/squads?team=${team.id}`)
  await expect(coach.getByLabel('Team', { exact: true })).toHaveValue(team.id)
  await coach.getByRole('checkbox', { name: /Pat Player/ }).check()
  await coach.getByRole('button', { name: 'Save squad' }).click()
  await expect(coach.getByText('Saved: 1 player.')).toBeVisible()
  expect(await coach.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
  await coach.setViewportSize({ width: 1280, height: 800 })

  // The coach asks that team only.
  const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString()
  await coach.goto('/admin/availability')
  await coach.getByRole('button', { name: '+ New Window' }).click()
  await coach.getByLabel('Title').fill(title)
  await coach.getByLabel('Window Start').fill(day(11).slice(0, 10))
  await coach.getByLabel('Window End').fill(day(13).slice(0, 10))
  await coach.getByLabel('Response Deadline').fill(day(9).slice(0, 16))
  await coach.getByRole('radio', { name: 'Chosen teams' }).check()
  await coach.getByRole('checkbox', { name: team.name }).check()
  await expect(coach.getByText('1 player will be asked.')).toBeVisible()
  await coach.getByRole('button', { name: 'Create Window' }).click()
  await expect(coach.getByText(`Asked: ${team.name}`)).toBeVisible()
  const window = (await listWindows(await signInAs('coach'))).find(w => w.title === title)!
  await setMatchesWindow(await signInAs('coach'), [match.id], window.id)

  // Pat is asked; the family of a child who is not in the squad is not.
  await player.goto('/dashboard')
  await expect(player.getByText(title)).toBeVisible()
  await player.goto('/notifications')
  await expect(player.getByText(`Availability requested: ${title}`)).toBeVisible()
  await guardian.goto('/notifications')
  await expect(guardian.getByRole('heading', { name: /notifications/i }).first()).toBeVisible()
  await expect(guardian.getByText(title)).toHaveCount(0)
  await guardian.goto('/dashboard')
  await expect(guardian.getByText(title)).toHaveCount(0)

  // The coach adds the junior: now the guardian is asked, and answers for them.
  await coach.goto(`/admin/squads?team=${team.id}`)
  await coach.getByRole('checkbox', { name: /Jamie Lewis/ }).check()
  await coach.getByRole('button', { name: 'Save squad' }).click()
  await expect(coach.getByText('Saved: 2 players.')).toBeVisible()
  await guardian.goto('/dashboard')
  await guardian.getByText(title).click()
  await expect(guardian.getByRole('button', { name: 'Jamie Lewis' })).toBeVisible()
  await guardian.getByRole('button', { name: /Available/ }).first().click()
  await expect(guardian.getByText('Response saved.')).toBeVisible()

  // The coach sees exactly those asked, the child included.
  await coach.goto(`/admin/availability/${window.id}`)
  await expect(coach.getByText('Jamie Lewis')).toBeVisible()
  await expect(coach.getByText('Pat Player')).toBeVisible()
  await expect(coach.getByText('Alex Adams')).toHaveCount(0)

  // The squad is listed first; the junior is marked and can be picked next to an adult.
  await coach.goto(`/admin/matches/${match.id}/select`)
  await expect(coach.getByRole('heading', { name: `${team.name} squad` })).toBeVisible()
  await expect(coach.getByRole('heading', { name: 'Other players' })).toBeVisible()
  const rows = coach.locator('.sx-player-row')
  await expect(rows.nth(0)).toContainText('Jamie Lewis')
  await expect(rows.nth(0)).toContainText('Junior playing up')
  await expect(rows.nth(1)).toContainText('Pat Player')
  await expect(rows.nth(1)).not.toContainText('Junior playing up')
  await rows.nth(0).click()
  await rows.nth(1).click()
  await coach.getByRole('button', { name: 'Announce →' }).click()
  await expect(coach.getByText('Selection announced!')).toBeVisible()

  // Visitors see the junior by first name and initial, in a senior side too.
  await visitor.goto(`/matches/${match.id}`)
  const xi = visitor.getByTestId('announced-xi')
  await expect(xi).toContainText('Jamie L.')
  await expect(xi).toContainText('Pat Player')
  await expect(visitor.getByText('Jamie Lewis')).toHaveCount(0)
})
