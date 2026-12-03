import { test as setup, expect } from '@playwright/test'
import { PASSWORD, PERSONAS, authFile, emailOf } from './helpers/personas'

// Signs each seeded persona in through the real /login page and saves its session for that persona's project.
for (const persona of PERSONAS) {
  setup(`sign in as ${persona}`, async ({ page }) => {
    await page.goto('/login')
    await page.getByPlaceholder('you@example.com').fill(emailOf(persona))
    await page.getByPlaceholder('Your password').fill(PASSWORD)
    await page.getByRole('button', { name: /sign in/i }).click()
    await page.waitForURL('**/dashboard')
    await expect(page.locator('body')).not.toContainText('Invalid email or password')
    await page.context().storageState({ path: authFile(persona) })
  })
}
