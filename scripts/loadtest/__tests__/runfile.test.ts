import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { emptyRunFile, readRunFile, removeRunFile, writeRunFile } from '../runfile'

describe('run file', () => {
  const dir = mkdtempSync(join(tmpdir(), 'lt-'))
  it('round-trips and starts empty', () => {
    expect(readRunFile('abc', dir)).toBeNull()
    const f = { ...emptyRunFile('abc'), teamId: 't1', matchIds: ['m1'], userIds: ['u1'], playerIds: ['p1'] }
    writeRunFile(f, dir)
    expect(readRunFile('abc', dir)).toEqual(f)
    removeRunFile('abc', dir)
    expect(readRunFile('abc', dir)).toBeNull()
  })
  it('refuses to store anything that looks like a key', () => {
    const f = { ...emptyRunFile('abc'), teamId: 'eyJhbGciOiJIUzI1NiJ9.x.y' }
    expect(() => writeRunFile(f, dir)).toThrow(/key/)
  })
})

describe('otherRunAlive', () => {
  it('is false for this process, a missing pid, or a dead one; true for a live other process', async () => {
    const { otherRunAlive } = await import('../runfile')
    expect(otherRunAlive(null)).toBe(false)
    expect(otherRunAlive({ ...emptyRunFile('a') })).toBe(false)
    expect(otherRunAlive({ ...emptyRunFile('a'), pid: 2 ** 22 + 12345 })).toBe(false)
    expect(otherRunAlive({ ...emptyRunFile('a'), pid: process.ppid })).toBe(true)
  })
})
