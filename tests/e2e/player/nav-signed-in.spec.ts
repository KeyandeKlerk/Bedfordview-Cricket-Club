import { test, expect } from '@playwright/test'

/** Redesign B2: signed in on a desktop, the public menu stays in the bar; the member's own links sit behind My club. */
for (const width of [1280, 1440]) {
  test(`signed in at ${width}px: public links stay, My club holds the member links`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/fixtures')
    const links = page.locator('.nav-links')
    await expect(links.getByRole('link', { name: 'Fixtures' })).toBeVisible()
    await expect(links.getByRole('link', { name: 'Stats' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Menu' })).toBeHidden()

    const myClub = page.getByRole('button', { name: /My club/ })
    await myClub.click()
    await expect(myClub).toHaveAttribute('aria-expanded', 'true')
    await expect(page.getByRole('link', { name: 'My club', exact: true })).toHaveAttribute('href', '/dashboard')
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Admin' })).toHaveCount(0) // the player has no capability

    await page.keyboard.press('Escape')
    await expect(myClub).toHaveAttribute('aria-expanded', 'false')
    await expect(myClub).toBeFocused()

    // Nothing in the bar runs off the right edge.
    const right = await page.locator('.nav-inner').evaluate((el) => Math.max(...Array.from(el.querySelectorAll('*')).map((n) => n.getBoundingClientRect().right)))
    expect(right).toBeLessThanOrEqual(width)
  })
}
