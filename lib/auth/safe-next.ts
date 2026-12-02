const DEFAULT_NEXT = '/dashboard'

/**
 * Returns a same-origin relative redirect target (path + query + hash), or
 * `/dashboard` when `next` is missing or could leave the origin (open-redirect guard).
 * Control characters and backslashes are rejected before and after decoding because
 * browsers strip tabs/newlines and treat `\` like `/`.
 */
export function safeNext(next: string | null, origin: string): string {
  if (!next || !next.startsWith('/')) return DEFAULT_NEXT
  let decoded: string
  try {
    decoded = decodeURIComponent(next)
  } catch {
    return DEFAULT_NEXT
  }
  const bad = /[\\\u0000-\u001f\u007f]/
  if (bad.test(next) || bad.test(decoded)) return DEFAULT_NEXT
  if (next.startsWith('//') || decoded.startsWith('//')) return DEFAULT_NEXT
  try {
    const url = new URL(next, origin)
    if (url.origin !== new URL(origin).origin) return DEFAULT_NEXT
    return url.pathname + url.search + url.hash
  } catch {
    return DEFAULT_NEXT
  }
}
