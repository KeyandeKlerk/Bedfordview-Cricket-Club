/** Public origin of the site (no trailing slash): NEXT_PUBLIC_SITE_URL, else the fallback (e.g. the request origin). */
export function siteOrigin(fallback = ''): string {
  return (process.env.NEXT_PUBLIC_SITE_URL ?? '').trim().replace(/\/+$/, '') || fallback.replace(/\/+$/, '')
}
