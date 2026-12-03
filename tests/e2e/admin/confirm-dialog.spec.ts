import { test, expect } from '@playwright/test'
import { serviceDb, tag } from '../helpers/db'

/** P2-33: destructive actions ask through an accessible dialog (focus moves in, Escape cancels), not window.confirm. */
test('deleting an opponent asks in a modal dialog; Escape cancels and Delete removes it', async ({ page }) => {
  const name = `Dialog Opp ${tag()}`
  const { error } = await serviceDb().from('opponents').insert({ canonical_name: name })
  expect(error).toBeNull()

  await page.goto('/admin/opponents')
  const row = page.getByRole('row').filter({ hasText: name })
  await row.getByRole('button', { name: 'Delete' }).click()

  const dialog = page.getByRole('alertdialog', { name: /Delete this opponent/ })
  await expect(dialog).toBeVisible()
  await expect(dialog).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(row).toBeVisible()

  await row.getByRole('button', { name: 'Delete' }).click()
  await dialog.getByRole('button', { name: 'Delete' }).click()
  await expect(row).toHaveCount(0)
  const { data } = await serviceDb().from('opponents').select('id').eq('canonical_name', name)
  expect(data).toEqual([])
})
