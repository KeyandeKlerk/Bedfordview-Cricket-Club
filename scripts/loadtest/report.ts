import type { LoadtestArgs } from './args'
import type { Probe } from './runner'
import { percentile } from './stats'
import type { Target } from './target'

export type RunSummary = {
  args: LoadtestArgs
  target: Target
  commit: string
  date: string
  baselineRttMs: number
  results: { matches: number; best: number | null; machineLimitedAt: number | null; lastReasons: string[]; probes: Probe[] }[]
}

const s = (ms: number | null) => (ms === null ? '–' : ms === Number.POSITIVE_INFINITY ? 'never' : `${(ms / 1000).toFixed(2)} s`)
const pct = (n: number, of: number) => (of === 0 ? '0 %' : `${((n / of) * 100).toFixed(1)} %`)

/** The capacity report: the answer first, then every probe, then how the run was set up. Never includes a key. */
export function renderReport(run: RunSummary): { markdown: string; json: string } {
  const { args, target } = run
  const host = new URL(target.siteUrl).host
  const lines: string[] = [
    `# Capacity: ${host}, ${run.date}`,
    '',
    `Plan: ${args.plan} · Compute: ${args.compute} · Supabase project ${target.ref}`,
    '',
    '## Answer',
    '',
    '| Matches | Viewers per match | First limit at the boundary |',
    '| --- | --- | --- |',
  ]
  for (const r of run.results) {
    const best = r.best !== null ? String(r.best)
      : r.machineLimitedAt !== null ? 'not measured'
      : `fails at ${r.probes[0]?.viewersPerMatch ?? 25}`
    const limit = r.machineLimitedAt !== null
      ? `limited by the test machine at ${r.machineLimitedAt} (not the site's limit)`
      : r.lastReasons.length ? r.lastReasons.join('; ') : `none up to ${args.maxViewers}`
    lines.push(`| ${r.matches} | ${best} | ${limit} |`)
  }
  lines.push('', `"Good" means: a ball reaches 95 % of viewers within ${args.thresholds.screenP95Ms / 1000} s, the scorer's save ` +
    `takes at most ${args.thresholds.saveP95Ms / 1000} s plus this machine's round trip (p95), no ball fails to save after a retry, ` +
    `at most ${args.thresholds.missedPct} % of live events and ${args.thresholds.readErrorPct} % of reads fail, and no viewer is refused.`)

  lines.push('', '## Every probe', '', '| Matches | Viewers per match | Result | Ball to screen p50 / p95 | Live event p95 | Missed | Scorer save p95 | Reads p95 | Read errors | Refused | Page load p95 | Page load errors |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |')
  for (const r of run.results) {
    for (const p of r.probes) {
      const m = p.metrics
      lines.push(`| ${p.matches} | ${p.viewersPerMatch} | ${p.verdict.good ? '✓' : `✗ ${p.verdict.reasons.join('; ')}`} | ` +
        `${s(percentile(m.screenMs, 50))} / ${s(percentile(m.screenMs, 95))} | ${s(percentile(m.deliveryMs, 95))} | ` +
        `${pct(m.missedEvents, m.expectedEvents)} | ${s(percentile(m.saveMs, 95))} | ${s(percentile(m.readMs, 95))} | ` +
        `${pct(m.readErrors, m.reads)} | ${m.refusedConnections} | ${s(percentile(m.pageLoadMs, 95))} | ${pct(m.pageLoadErrors, m.pageLoadMs.length)} |`)
    }
  }

  lines.push('', '## Settings', '',
    `- Site: ${target.siteUrl}`,
    `- Match counts: ${args.matches.join(', ')}; viewers per match from 25 up to ${args.maxViewers}`,
    `- Steps of ${args.stepMinutes} min (viewers join over the first 30 s); one ball every ${args.ballSeconds} s per match; ` +
      `undo rate ${(args.undoRate * 100).toFixed(0)} %; ${args.overs}-over innings; page loads ${args.pageLoads ? 'on' : 'off'}`,
    `- This machine's round trip to the project (no load): ${Math.round(run.baselineRttMs)} ms`,
    `- Git commit ${run.commit}`,
    '- Caveat: all viewers run from one machine and one network; a home router can limit thousands of connections (that would make the number lower, not higher).',
    '')

  const json = JSON.stringify({
    date: run.date, commit: run.commit, site: target.siteUrl, ref: target.ref, plan: args.plan, compute: args.compute,
    baselineRttMs: run.baselineRttMs,
    settings: { matches: args.matches, maxViewers: args.maxViewers, stepMinutes: args.stepMinutes, ballSeconds: args.ballSeconds,
      undoRate: args.undoRate, overs: args.overs, pageLoads: args.pageLoads, thresholds: args.thresholds },
    results: run.results,
  }, null, 2)
  return { markdown: lines.join('\n'), json }
}
