import { describe, expect, it } from 'vitest'
import { socialLinksToForm, validateSocialLinks } from '../social-links'

describe('validateSocialLinks', () => {
  it('keeps https links and drops blanks', () => {
    expect(validateSocialLinks({ facebook: ' https://facebook.com/bcc ', instagram: '' })).toEqual({
      ok: true, value: { facebook: 'https://facebook.com/bcc' },
    })
  })
  it('rejects http, javascript and junk', () => {
    for (const bad of ['http://x.com', 'javascript:alert(1)', 'not a url', 'https://']) {
      expect(validateSocialLinks({ website: bad }).ok).toBe(false)
    }
  })
  it('names the offending field', () => {
    const r = validateSocialLinks({ youtube: 'ftp://y' })
    expect(r).toEqual({ ok: false, error: 'YouTube must be a full https:// link.' })
  })
})

describe('socialLinksToForm', () => {
  it('fills missing keys and ignores unknown ones', () => {
    expect(socialLinksToForm({ x: 'https://x.com/a', tiktok: 'https://t' })).toEqual({
      facebook: '', instagram: '', x: 'https://x.com/a', youtube: '', website: '',
    })
    expect(socialLinksToForm(null).website).toBe('')
  })
})
