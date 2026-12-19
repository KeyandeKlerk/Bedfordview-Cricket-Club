import { test, expect } from '@playwright/test'
import { serviceDb, userIdOf } from '../helpers/db'
import { emailOf } from '../helpers/personas'

/**
 * membership_renew_due: a member whose membership ends within the renewal window sees "Renew" on the dashboard,
 * which opens the shop for their player with the renewal offer. The fixture membership (service role) is removed
 * afterwards.
 */
test('membership ending soon → dashboard Renew → shop renewal offer', async ({ page }) => {
  const db = serviceDb()
  const uid = await userIdOf(emailOf('player'))
  const { data: player, error: pe } = await db.from('players').select('id').eq('user_id', uid).single()
  if (pe) throw pe
  const validUntil = new Date(Date.now() + 20 * 86_400_000).toISOString()
  const { data: mem, error } = await db.from('memberships').insert({
    player_id: player.id, user_id: uid, tier: 'senior', status: 'active',
    valid_from: new Date(Date.now() - 345 * 86_400_000).toISOString(), valid_until: validUntil,
  }).select('id').single()
  if (error) throw error
  try {
    await page.goto('/dashboard')
    const renew = page.getByTestId('dashboard-renew')
    await expect(renew).toBeVisible()
    await renew.click()
    await page.waitForURL(new RegExp(`/club/membership\\?for=${player.id}`))
    await expect(page.getByTestId('renew-due')).toContainText('ends in 20 days')
    await expect(page.getByRole('button', { name: 'Renew', exact: true })).toBeVisible()
  } finally {
    await db.from('memberships').delete().eq('id', mem.id)
  }
})
