import type { Page } from '@playwright/test'

export type DbFailure = { url: string; status: number }

/**
 * Records every failed Supabase REST/RPC response (>= 400) and uncaught page error. A column-granted table read
 * with `select('*')` as anon is a 401/403 (42501) here even when the page swallows it (Review Focus 1).
 */
export function watchDbFailures(page: Page, opts: { allow?: RegExp[] } = {}) {
  const failures: DbFailure[] = []
  const pageErrors: string[] = []
  page.on('response', (res) => {
    const url = res.url()
    if (!/\/rest\/v1\//.test(url) || res.status() < 400) return
    if (opts.allow?.some((r) => r.test(url))) return
    failures.push({ url, status: res.status() })
  })
  page.on('pageerror', (err) => pageErrors.push(err.message))
  return { failures, pageErrors }
}
