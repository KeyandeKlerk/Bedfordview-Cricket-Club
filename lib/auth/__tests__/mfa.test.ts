import { describe, expect, it } from 'vitest'
import { mfaStep } from '../mfa'

describe('mfaStep', () => {
  it('done_when_aal2', () => {
    expect(mfaStep({ currentLevel: 'aal2' }, [])).toBe('done')
  })
  it('verify_when_verified_totp_factor', () => {
    expect(mfaStep({ currentLevel: 'aal1' }, [{ id: 'f', status: 'verified' }])).toBe('verify')
  })
  it('enrol_when_only_unverified_or_none', () => {
    expect(mfaStep({ currentLevel: 'aal1' }, [])).toBe('enrol')
    expect(mfaStep({ currentLevel: 'aal1' }, [{ id: 'f', status: 'unverified' }])).toBe('enrol')
  })
})
