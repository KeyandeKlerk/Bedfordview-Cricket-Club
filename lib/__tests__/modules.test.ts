import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { MODULES, moduleLabel, moduleOn } from '../modules'

describe('module registry', () => {
  it('lists the same modules as private.known_features(), each with a label and neutral copy', () => {
    const sql = readFileSync(path.join(__dirname, '../../supabase/migrations/20261203000100_p3_entitlements.sql'), 'utf8')
    const m = /select array\[([^\]]+)\]/.exec(sql)!
    const known = [...m[1].matchAll(/'([a-z_]+)'/g)].map(x => x[1])
    expect(MODULES.map(x => x.key)).toEqual(known)
    for (const x of MODULES) {
      expect(x.label).toBeTruthy()
      expect(x.neutral).toBeTruthy()
    }
    expect(moduleLabel('shop')).toBe('Shop & memberships')
  })

  it('a module is on only when it is in the list', () => {
    expect(moduleOn(['shop'], 'shop')).toBe(true)
    expect(moduleOn(['shop'], 'juniors')).toBe(false)
    expect(moduleOn([], 'shop')).toBe(false)
  })

  it('an unreadable list shows everything (the database still decides), and so does having no module', () => {
    expect(moduleOn(null, 'shop')).toBe(true)
    expect(moduleOn([], undefined)).toBe(true)
  })
})
