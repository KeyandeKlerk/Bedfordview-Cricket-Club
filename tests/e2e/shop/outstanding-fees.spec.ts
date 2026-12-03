import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'

/**
 * outstanding_fees_report: shop staff open Admin → Memberships (list_outstanding_fees), filter to players with no
 * membership, and download the CSV (BOM + header + one line per shown row).
 */
test('shop sees outstanding fees and downloads the CSV', async ({ page }) => {
  await page.goto('/admin/memberships')
  const table = page.getByTestId('outstanding-fees')
  await expect(table).toBeVisible()
  await expect(table).toContainText('No membership')

  await page.getByRole('button', { name: /^No membership \(\d+\)$/ }).click()
  const rows = await table.locator('tbody tr').count()
  expect(rows).toBeGreaterThan(0)

  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download CSV' }).click()])
  expect(download.suggestedFilename()).toMatch(/^outstanding-fees-\d{4}-\d{2}-\d{2}\.csv$/)
  const csv = await readFile((await download.path())!, 'utf8')
  expect(csv.startsWith('﻿"First name","Last name"')).toBe(true)
  expect(csv.trim().split('\r\n')).toHaveLength(rows + 1)
})
