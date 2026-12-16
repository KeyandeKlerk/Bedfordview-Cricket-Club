// scripts/lib/uptime.mjs — uptime check of every club's /api/health (P3-7). Needs no secrets.
import { publicHost } from './provision.mjs'

export const healthUrl = (club) => `https://${publicHost(club)}/api/health`

/** One probe: ok only for HTTP 200 with {status:'ok'} within the timeout. Never throws. */
export async function checkClub(club, { fetchImpl = fetch, timeoutMs = 15000 } = {}) {
  const url = healthUrl(club)
  const started = Date.now()
  try {
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs), headers: { 'cache-control': 'no-cache' }, redirect: 'manual' })
    const body = await res.json().catch(() => null)
    const ok = res.status === 200 && body?.status === 'ok'
    return { slug: club.slug, url, ok, status: res.status, detail: ok ? 'ok' : `HTTP ${res.status}${body?.db ? ` (db ${body.db})` : ''}`, ms: Date.now() - started }
  } catch (e) {
    return { slug: club.slug, url, ok: false, status: 0, detail: e?.name === 'TimeoutError' ? `no answer within ${timeoutMs / 1000}s` : `unreachable (${e?.cause?.code ?? e?.message ?? 'error'})`, ms: Date.now() - started }
  }
}

/** One retry after a failure, so a single blip does not page anyone. */
export async function checkFleet(clubs, opts = {}) {
  const results = []
  for (const c of clubs) {
    let r = await checkClub(c, opts)
    if (!r.ok) r = { ...(await checkClub(c, opts)), retried: true }
    results.push(r)
  }
  return results
}

export function summarize(results) {
  const failed = results.filter((r) => !r.ok)
  const lines = results.map((r) => `${r.ok ? 'UP  ' : 'DOWN'} ${r.slug.padEnd(20)} ${r.url} - ${r.detail} (${r.ms}ms)`)
  lines.push('', failed.length ? `${failed.length} of ${results.length} club(s) DOWN: ${failed.map((r) => r.slug).join(', ')}` : `All ${results.length} club(s) up.`)
  return { ok: failed.length === 0, text: lines.join('\n') }
}
