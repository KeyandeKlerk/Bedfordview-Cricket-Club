import { describe, expect, it, vi } from 'vitest'
import { DbError } from '../errors'
import { actionFailure } from '../action-result'

describe('actionFailure', () => {
  it('passes DbError copy through without logging', () => {
    const log = vi.fn()
    expect(actionFailure(new DbError('FORBIDDEN'), log)).toEqual({ ok: false, error: new DbError('FORBIDDEN').message })
    expect(log).not.toHaveBeenCalled()
  })
  it('maps anything else to a generic message and logs it', () => {
    const log = vi.fn()
    const r = actionFailure(new Error('secret SERVICE_ROLE detail'), log)
    expect(r).toEqual({ ok: false, error: 'Something went wrong' })
    expect(JSON.stringify(r)).not.toContain('secret')
    expect(log).toHaveBeenCalledOnce()
  })
})
