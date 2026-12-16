import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { MODULES, moduleLabel, moduleOn } from '../modules'

describe('module registry', () => {
  it('lists the same modules as private.known_features(), each with a label and neutral copy', () => {
    // The latest migration that defines the list is the one in force.
    const dir = path.join(__dirname, '../../supabase/migrations')
    const defs = readdirSync(dir).sort().map(f => readFileSync(path.join(dir, f), 'utf8'))
      .map(sql => /function private\.known_features\(\)[^$]*\$\$ select array\[([^\]]+)\]/.exec(sql)).filter(x => x !== null)
    const m = defs.at(-1)!
    const known = [...m[1].matchAll(/'([a-z_]+)'/g)].map(x => x[1])
    expect(MODULES.map(x => x.key)).toEqual(known)
    for (const x of MODULES) {
      expect(x.label).toBeTruthy()
      expect(x.neutral).toBeTruthy()
    }
    expect(moduleLabel('shop')).toBe('Shop')
    expect(moduleLabel('memberships')).toBe('Memberships')
  })

  it('a module is on only when it is in the list', () => {
    expect(moduleOn(['shop'], 'shop')).toBe(true)
    expect(moduleOn(['shop'], 'juniors')).toBe(false)
    expect(moduleOn([], 'shop')).toBe(false)
  })

  it('something shared by two modules shows while either is on', () => {
    expect(moduleOn(['memberships'], ['shop', 'memberships'])).toBe(true)
    expect(moduleOn(['juniors'], ['shop', 'memberships'])).toBe(false)
    expect(moduleOn(null, ['shop', 'memberships'])).toBe(true)
  })

  it('an unreadable list shows everything (the database still decides), and so does having no module', () => {
    expect(moduleOn(null, 'shop')).toBe(true)
    expect(moduleOn([], undefined)).toBe(true)
  })
})
