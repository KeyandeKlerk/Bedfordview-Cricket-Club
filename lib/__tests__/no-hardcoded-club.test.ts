import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = path.resolve(__dirname, '..', '..')
const DIRS = ['app', 'components', 'lib']
const SKIP_DIRS = new Set(['__tests__', 'node_modules', '.next'])
// Club identity comes from club_settings (short_name/name). Tests, docs, migrations and the seed are not scanned.
const PATTERN = /Bedfordview|\bBCC\b/
const CODE = /\.(ts|tsx|js|jsx|css)$/

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name)
    if (statSync(full).isDirectory()) {
      if (!SKIP_DIRS.has(name)) walk(full, out)
    } else if (CODE.test(name) && !/\.test\.tsx?$/.test(name)) {
      out.push(full)
    }
  }
  return out
}

describe('no hard-coded club identity', () => {
  it('app/, components/ and lib/ contain no "Bedfordview" or "BCC" club labels', () => {
    const hits: string[] = []
    for (const d of DIRS) {
      for (const file of walk(path.join(ROOT, d))) {
        readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
          if (PATTERN.test(line)) hits.push(`${path.relative(ROOT, file)}:${i + 1}: ${line.trim()}`)
        })
      }
    }
    expect(hits, hits.join('\n')).toEqual([])
  })
})
