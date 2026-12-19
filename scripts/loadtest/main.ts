import { execSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Aborted, abortRun } from './abort'
import { parseArgs, type LoadtestArgs } from './args'
import { cleanup, setupFixtures } from './fixtures'
import { baselineRtt } from './health'
import { renderReport, type RunSummary } from './report'
import { otherRunAlive, readRunFile } from './runfile'
import { MatchCountRun } from './runner'
import { searchLimit } from './search'
import { preflight, resolveTarget, type Target } from './target'

const log = (msg: string) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${msg}`)
const TIDY_TIMEOUT_MS = 120_000

async function tidy(target: Target): Promise<void> {
  log('Cleaning up…')
  const timeout = new Promise<never>((_, reject) => setTimeout(() => reject(new Error('cleanup took over 2 minutes')), TIDY_TIMEOUT_MS).unref())
  const { removed, leftovers } = await Promise.race([cleanup(target), timeout])
  log(`Removed ${Object.entries(removed).map(([k, n]) => `${n} ${k}`).join(', ')}.`)
  log(leftovers.length ? `STILL LEFT: ${leftovers.join(', ')}. Run again with --cleanup.` : 'Nothing from the load test is left.')
}

function writeReport(args: LoadtestArgs, target: Target, baseline: number, results: RunSummary['results']): string {
  const date = new Date().toISOString().slice(0, 10)
  const commit = (() => { try { return execSync('git rev-parse --short HEAD').toString().trim() } catch { return 'unknown' } })()
  const { markdown, json } = renderReport({ args, target, commit, date, baselineRttMs: baseline, results })
  mkdirSync(args.out, { recursive: true })
  const base = join(args.out, `${date}-${new URL(target.siteUrl).host.replace(/[^a-z0-9.-]/gi, '_')}`)
  writeFileSync(`${base}.md`, markdown)
  writeFileSync(`${base}.json`, json)
  return `${base}.md`
}

async function run(args: LoadtestArgs, target: Target): Promise<void> {
  const maxMatches = Math.max(...args.matches)
  await preflight(target, maxMatches * args.maxViewers + 50)
  const previous = readRunFile(target.ref)
  if (otherRunAlive(previous)) throw new Error(`Another load test on ${target.ref} is running (process ${previous!.pid}). Wait for it or stop it first.`)
  if (previous) { log('A previous run left a run file; cleaning that up first.'); await tidy(target) }

  let signals = 0
  const onSignal = (sig: string) => {
    signals++
    if (signals === 1) { log(`${sig}: stopping after the current request, then cleaning up (Ctrl-C again to quit at once).`); abortRun(); return }
    log('Quitting without cleanup. Run again with --cleanup to remove the test data.')
    process.exit(130)
  }
  process.on('SIGINT', () => onSignal('SIGINT'))
  process.on('SIGTERM', () => onSignal('SIGTERM'))

  let current: MatchCountRun | null = null
  const results: RunSummary['results'] = []
  let report: string | null = null
  try {
    log(`Setting up ${maxMatches} scorer${maxMatches === 1 ? '' : 's'} and the test team on ${target.siteUrl}…`)
    const fixtures = await setupFixtures(target, maxMatches)
    const baseline = await baselineRtt(target)
    log(`Round trip from this machine: ${Math.round(baseline)} ms`)
    for (const matches of args.matches) {
      current = new MatchCountRun(args, target, fixtures, matches)
      try {
        await current.start()
        const r = await searchLimit(v => current!.step(v, log), args.maxViewers)
        results.push({ matches, ...r, probes: current.probes })
      } finally {
        await current.stop()
        current = null
      }
      const r = results[results.length - 1]
      log(`${matches} match${matches === 1 ? '' : 'es'}: ${r.best === null ? 'no good step' : `good up to ${r.best} viewers each`}`)
      report = writeReport(args, target, baseline, results) // after every match count, so a later failure loses nothing
      if (r.best === null && r.lastReasons.some(x => /save/.test(x))) { log('Scoring itself failed; skipping larger match counts.'); break }
    }
  } catch (e) {
    if (!(e instanceof Aborted)) throw e
  } finally {
    await current?.stop().catch(() => undefined)
    if (report) log(`Report: ${report}`)
    await tidy(target)
  }
  if (signals > 0) process.exit(130)
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  if (args.cleanup && !args.target) throw new Error('--cleanup needs --target too (to check the site and project match).')
  const target = await resolveTarget(args)
  if (args.cleanup) {
    const f = readRunFile(target.ref)
    if (otherRunAlive(f)) throw new Error(`A load test on ${target.ref} is still running (process ${f!.pid}); stop it first.`)
    await tidy(target)
    return
  }
  await run(args, target)
  process.exit(0)
}

main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1) })
