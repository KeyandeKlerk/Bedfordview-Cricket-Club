import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { FEATURES, FEATURE_LABELS, FEATURE_NEUTRAL } from '../features'

describe('feature allowlist parity', () => {
  it('lib/features.ts FEATURES matches private.known_features()', () => {
    const sql = readFileSync(path.join(__dirname, '../../supabase/migrations/20261203000100_p3_entitlements.sql'), 'utf8')
    const m = /select array\[([^\]]+)\]/.exec(sql)!
    const known = [...m[1].matchAll(/'([a-z_]+)'/g)].map(x => x[1])
    expect([...FEATURES]).toEqual(known)
    for (const f of FEATURES) {
      expect(FEATURE_LABELS[f]).toBeTruthy()
      expect(FEATURE_NEUTRAL[f]).toBeTruthy()
    }
  })
})
