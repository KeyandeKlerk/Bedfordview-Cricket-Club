import { describe, expect, it } from 'vitest'
import { DbError } from '@/lib/db/errors'
import { isLogicError, retryTransient, withTimeout } from '../retry'

describe('retryTransient', () => {
  it('retries a network error once', async () => {
    let n = 0
    expect(await retryTransient(async () => { if (n++ === 0) throw new Error('fetch failed'); return 'ok' }, 1)).toBe('ok')
    expect(n).toBe(2)
  })
  it('does not retry a logic error', async () => {
    let n = 0
    await expect(retryTransient(async () => { n++; throw new DbError('INVALID_BALL', 'x') }, 1)).rejects.toThrow()
    expect(n).toBe(1)
  })
  it('gives up after the second failure', async () => {
    await expect(retryTransient(async () => { throw new Error('boom') }, 1)).rejects.toThrow('boom')
  })
  it('knows the logic errors', () => {
    expect(isLogicError(new DbError('SEQUENCE_CONFLICT', 'x'))).toBe(true)
    expect(isLogicError(new Error('fetch failed'))).toBe(false)
  })
})

describe('withTimeout', () => {
  it('rejects a call that hangs', async () => {
    await expect(withTimeout(new Promise(() => {}), 20)).rejects.toThrow(/timed out/)
  })
  it('passes a fast call through', async () => expect(await withTimeout(Promise.resolve(3), 50)).toBe(3))
})
