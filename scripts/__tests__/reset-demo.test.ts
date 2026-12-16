import { describe, expect, it } from 'vitest'
import { DEMO_BUCKETS, emptyBuckets, guard, resetPlan } from '../reset-demo.mjs'

describe('reset-demo (P3-5)', () => {
  it('refuses without DEPLOYMENT_KIND=demo or a database URL', () => {
    expect(guard({ DEMO_DB_URL: 'postgresql://x' })).toMatch(/DEPLOYMENT_KIND/)
    expect(guard({ DEPLOYMENT_KIND: 'production', DEMO_DB_URL: 'postgresql://x' })).toMatch(/DEPLOYMENT_KIND/)
    expect(guard({ DEPLOYMENT_KIND: 'demo' })).toMatch(/DEMO_DB_URL/)
    expect(guard({ DEPLOYMENT_KIND: 'demo', DEMO_DB_URL: 'postgresql://x' })).toBeNull()
  })
  it('wipes through the database guard first, then seeds, then applies the demo overlay; stops on error', () => {
    const plan = resetPlan('postgresql://x')
    expect(plan.map((s: { label: string }) => s.label)).toEqual([
      'wipe (private.reset_demo)', 'seed (supabase/seed.sql)', 'demo overlay (supabase/demo/after-seed.sql)',
    ])
    for (const s of plan) expect(s.run[1]).toEqual(expect.arrayContaining(['ON_ERROR_STOP=1']))
    expect(plan[0].run[1]).toContain('select private.reset_demo();')
  })
  it('empties the gallery and payment-proofs buckets, walking folders', async () => {
    expect(DEMO_BUCKETS).toEqual(['gallery', 'payment-proofs'])
    const files: Record<string, Record<string, { name: string; id: string | null }[]>> = {
      gallery: { '': [{ name: 'album1', id: null }], album1: [{ name: 'a.jpg', id: 'x' }, { name: 'a-thumb.jpg', id: 'y' }] },
      'payment-proofs': { '': [{ name: 'order1', id: null }], order1: [{ name: 'p.pdf', id: 'z' }] },
    }
    const removed: string[] = []
    const db = { storage: { from: (b: string) => ({
      list: async (prefix: string) => ({ data: files[b][prefix] ?? [], error: null }),
      remove: async (paths: string[]) => { removed.push(...paths.map((p) => `${b}:${p}`)); return { error: null } },
    }) } }
    expect(await emptyBuckets(db)).toBe(3)
    expect(removed.sort()).toEqual(['gallery:album1/a-thumb.jpg', 'gallery:album1/a.jpg', 'payment-proofs:order1/p.pdf'])
  })
})
