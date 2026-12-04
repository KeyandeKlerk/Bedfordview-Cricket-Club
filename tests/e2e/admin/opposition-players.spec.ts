import { test, expect } from '@playwright/test'
import { serviceDb, tag } from '../helpers/db'

/**
 * opposition_players_admin: an admin sees an opponent's player list on /admin/opponents, renames a player (a name
 * already on the list is refused with the DUPLICATE_NAME copy), removes one and restores it. Fixture: a fresh opponent
 * with two list entries (service role), so seeded rows are never touched.
 */
test('admin manages an opponent player list', async ({ page }) => {
  const svc = serviceDb()
  const name = `List Opp ${tag()}`
  const { data: opp, error } = await svc.from('opponents').insert({ canonical_name: name }).select('id').single()
  if (error) throw error
  await svc.from('opposition_players').insert([{ opponent_id: opp.id, first_name: 'Ann', last_name: 'Lee' }, { opponent_id: opp.id, first_name: 'Bob', last_name: 'Ray' }])

  await page.goto('/admin/opponents')
  const row = page.getByRole('row', { name: new RegExp(name) })
  await row.getByRole('button', { name: 'Players (2)' }).click()
  const panel = page.getByTestId(`opposition-players-${opp.id}`)
  await expect(panel.getByRole('textbox', { name: 'First name of Ann Lee' })).toBeVisible()

  // Rename; then a clash with another player on the list.
  await panel.getByRole('textbox', { name: 'First name of Ann Lee' }).fill('Anne')
  await panel.getByRole('button', { name: 'Save Ann Lee' }).click()
  await expect(panel.getByRole('textbox', { name: 'First name of Anne Lee' })).toBeVisible()
  await panel.getByRole('textbox', { name: 'First name of Anne Lee' }).fill('bob')
  await panel.getByRole('textbox', { name: 'Surname of Anne Lee' }).fill('RAY')
  await panel.getByRole('button', { name: 'Save Anne Lee' }).click()
  await expect(panel.getByText('There is already a player with that name on this list.')).toBeVisible()

  // Remove (confirmed), then restore.
  await panel.getByRole('button', { name: 'Remove Bob Ray' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Remove', exact: true }).click()
  await expect(panel.getByRole('button', { name: 'Restore Bob Ray' })).toBeVisible()
  await expect(row.getByRole('button', { name: 'Players (1)' })).toBeVisible()
  await panel.getByRole('button', { name: 'Restore Bob Ray' }).click()
  await expect(panel.getByRole('button', { name: 'Remove Bob Ray' })).toBeVisible()

  const { data: rows } = await svc.from('opposition_players').select('name, archived_at').eq('opponent_id', opp.id).order('last_name')
  expect(rows).toEqual([{ name: 'Anne Lee', archived_at: null }, { name: 'Bob Ray', archived_at: null }])
})
