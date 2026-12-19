import type { Verdict } from './stats'

export type SearchResult = {
  /** Most viewers per match that was good; null when even the first probe failed. */
  best: number | null
  probes: number[]
  /** The probe where the test machine, not the site, gave out (the search stops there). */
  machineLimitedAt: number | null
  /** Why the first failing probe failed (the limit at the boundary). */
  lastReasons: string[]
}

const START = 25

/**
 * The design's search: double from 25 while good (up to the ceiling), then halve the gap between the last good
 * and the first failing count until it is within 10 % or 10 viewers.
 */
export async function searchLimit(runStep: (viewersPerMatch: number) => Promise<Verdict>, maxViewers: number): Promise<SearchResult> {
  const probes: number[] = []
  let lo: number | null = null
  let hi: number | null = null
  let lastReasons: string[] = []
  const probe = async (v: number): Promise<'good' | 'bad' | 'machine'> => {
    probes.push(v)
    const verdict = await runStep(v)
    if (verdict.machineLimited) { lastReasons = verdict.reasons; return 'machine' }
    if (verdict.good) return 'good'
    lastReasons = verdict.reasons
    return 'bad'
  }
  const stop = (machineLimitedAt: number | null): SearchResult => ({ best: lo, probes, machineLimitedAt, lastReasons })

  for (let v = Math.min(START, maxViewers); ; v = Math.min(v * 2, maxViewers)) {
    const r = await probe(v)
    if (r === 'machine') return stop(v)
    if (r === 'bad') { hi = v; break }
    lo = v
    if (v >= maxViewers) return stop(null)
  }
  while (lo !== null && hi - lo > Math.max(10, lo * 0.1)) {
    const mid = Math.round((lo + hi) / 2)
    const r = await probe(mid)
    if (r === 'machine') return stop(mid)
    if (r === 'good') lo = mid
    else hi = mid
  }
  return stop(null)
}
