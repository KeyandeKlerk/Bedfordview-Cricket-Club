import { monitorEventLoopDelay } from 'node:perf_hooks'
import type { Target } from './target'

/** Event-loop delay over a step: a busy test machine shows up here before it distorts the timings. */
export function measureLoop(): { stop(): number } {
  const h = monitorEventLoopDelay({ resolution: 20 })
  h.enable()
  return { stop: () => { h.disable(); return h.percentile(95) / 1e6 } }
}

/** Median of 5 trivial reads from this machine to the project with no load: the home-internet share of a timing. */
export async function baselineRtt(t: Target): Promise<number> {
  const times: number[] = []
  for (let i = 0; i < 5; i++) {
    const t0 = performance.now()
    await fetch(`${t.supabaseUrl}/rest/v1/`, { headers: { apikey: t.anonKey } }).then(r => r.arrayBuffer()).catch(() => undefined)
    times.push(performance.now() - t0)
  }
  return times.sort((a, b) => a - b)[2]
}
