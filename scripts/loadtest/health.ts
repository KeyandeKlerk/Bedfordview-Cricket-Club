import { monitorEventLoopDelay } from 'node:perf_hooks'
import type { Target } from './target'

/** Event-loop delay over a step: a busy test machine shows up here before it distorts the timings. */
export function measureLoop(): { stop(): number } {
  const h = monitorEventLoopDelay({ resolution: 20 })
  h.enable()
  return { stop: () => { h.disable(); return h.percentile(95) / 1e6 } }
}

/** Median of 5 tiny health checks from this machine to the project with no load: the home-internet share of a timing. */
export async function baselineRtt(t: Target, f: typeof fetch = fetch): Promise<number> {
  const times: number[] = []
  for (let i = 0; i < 5; i++) {
    const t0 = performance.now()
    const res = await f(`${t.supabaseUrl}/auth/v1/health`, { headers: { apikey: t.anonKey } })
    await res.arrayBuffer()
    if (!res.ok) throw new Error(`The project's auth health check answered ${res.status}; cannot measure the round trip.`)
    times.push(performance.now() - t0)
  }
  return times.sort((a, b) => a - b)[2]
}
