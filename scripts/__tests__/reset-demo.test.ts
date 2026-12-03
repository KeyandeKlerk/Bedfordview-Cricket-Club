import { describe, expect, it } from 'vitest'
import { guard, resetPlan } from '../reset-demo.mjs'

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
})
