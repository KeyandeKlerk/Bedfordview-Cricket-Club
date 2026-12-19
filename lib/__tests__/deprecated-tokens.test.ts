import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

// Redesign v2 §9 step 8: --sky, --gold and --lime (and their -dim / -glow variants) are gone. Use --accent-text,
// --warn and --accent; the colour channels (--c-sky, --c-gold, …) stay.
const ROOTS = ['app', 'components', 'lib']
const DEPRECATED = /var\(--(sky|gold|lime)(-dim|-glow)?[,)]|^\s*--(sky|gold|lime)(-dim|-glow)?\s*:/m

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) return name === 'node_modules' || name === '__tests__' ? [] : files(p)
    return /\.(tsx?|css)$/.test(name) ? [p] : []
  })
}

describe('deprecated colour tokens', () => {
  it('no file uses or defines --sky, --gold or --lime', () => {
    const offenders = ROOTS.flatMap(files).filter((f) => DEPRECATED.test(readFileSync(f, 'utf8')))
    expect(offenders).toEqual([])
  })
})
