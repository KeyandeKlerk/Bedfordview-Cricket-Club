export const SOCIAL_KEYS = ['facebook', 'instagram', 'x', 'youtube', 'website'] as const
export type SocialKey = (typeof SOCIAL_KEYS)[number]

export const SOCIAL_LABELS: Record<SocialKey, string> = {
  facebook: 'Facebook', instagram: 'Instagram', x: 'X', youtube: 'YouTube', website: 'Website',
}

export type SocialResult = { ok: true; value: Partial<Record<SocialKey, string>> } | { ok: false; error: string }

/** Blank entries are dropped; every kept value must be a well-formed https:// URL (mirrors the DB check). */
export function validateSocialLinks(input: Partial<Record<SocialKey, string>>): SocialResult {
  const value: Partial<Record<SocialKey, string>> = {}
  for (const k of SOCIAL_KEYS) {
    const raw = (input[k] ?? '').trim()
    if (!raw) continue
    let url: URL
    try { url = new URL(raw) } catch { return { ok: false, error: `${SOCIAL_LABELS[k]} must be a full https:// link.` } }
    if (url.protocol !== 'https:' || !url.hostname || !/^https:\/\//i.test(raw)) {
      return { ok: false, error: `${SOCIAL_LABELS[k]} must be a full https:// link.` }
    }
    value[k] = raw
  }
  return { ok: true, value }
}

/** Reads the stored jsonb back into form strings, ignoring unknown keys. */
export function socialLinksToForm(json: unknown): Record<SocialKey, string> {
  const o = json && typeof json === 'object' && !Array.isArray(json) ? (json as Record<string, unknown>) : {}
  const out = {} as Record<SocialKey, string>
  for (const k of SOCIAL_KEYS) out[k] = typeof o[k] === 'string' ? (o[k] as string) : ''
  return out
}
