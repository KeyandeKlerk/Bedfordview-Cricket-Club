import { beforeAll, expect, it } from 'vitest'
import { listEnabledModules } from '@/lib/db/club'
import { anonDb, loadAdminEnv, serviceDb } from './helpers'

beforeAll(() => loadAdminEnv())

it('a visitor reads which modules are on, and a switch shows on the next read', async () => {
  const svc = serviceDb()
  const { data } = await svc.from('club_entitlements').select('features').single().throwOnError()
  const before = data!.features as Record<string, boolean>
  const set = (features: Record<string, boolean>) => svc.from('club_entitlements').update({ features }).not('features', 'is', null).throwOnError()
  try {
    await set({ ...before, shop: true, juniors: true })
    expect(await listEnabledModules(anonDb())).toEqual(expect.arrayContaining(['shop', 'juniors']))
    await set({ ...before, shop: false, memberships: true, juniors: true })
    const after = await listEnabledModules(anonDb())
    expect(after).not.toContain('shop')
    expect(after).toContain('juniors')
    expect(after).toContain('memberships')
  } finally {
    await set(before)
  }
})
