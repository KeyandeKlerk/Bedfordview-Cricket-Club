import { execSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs, type LoadtestArgs } from './args'
import { cleanup, setupFixtures } from './fixtures'
import { baselineRtt } from './health'
import { renderReport, type RunSummary } from './report'
import { otherRunAlive, readRunFile } from './runfile'
import { MatchCountRun } from './runner'
import { searchLimit } from './search'
import { preflight, resolveTarget, type Target } from './target'

const log = (msg: string) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${msg}`)

async function tidy(target: Target): Promise<void> {
  log('Cleaning up…')
  const { removed, leftovers } = await cleanup(target)
  log(`Removed ${Object.entries(removed).map(([k, n]) => `${n} ${k}`).join(', ')}.`)
  log(leftovers.length ? `STILL LEFT: ${leftovers.join(', ')}. Run again with --cleanup.` : 'Nothing from the load test is left.')
}

async function run(args: LoadtestArgs, target: Target): Promise<void> {
  const maxMatches = Math.max(...args.matches)
  await preflight(target, maxMatches * args.maxViewers + 50)
  const previous = readRunFile(target.ref)
  if (otherRunAlive(previous)) throw new Error(`Another load test on ${target.ref} is running (process ${previous!.pid}). Wait for it or stop it first.`)
  if (previous) { log('A previous run left a run file; cleaning that up first.'); await tidy(target) }

  let current: MatchCountRun | null = null
  let stopping = false
  const onSignal = async (sig: string) => {
    if (stopping) return
    stopping = true
    log(`${sig}: stopping.`)
    await current?.stop().catch(() => undefined)
    await tidy(target).catch(e => log(`Cleanup failed: ${e instanceof Error ? e.message : e}. Run with --cleanup.`))
    process.exit(130)
  }
  process.on('SIGINT', () => void onSignal('SIGINT'))
  process.on('SIGTERM', () => void onSignal('SIGTERM'))

  try {
    log(`Setting up ${maxMatches} scorer${maxMatches === 1 ? '' : 's'} and the test team on ${target.siteUrl}…`)
    const fixtures = await setupFixtures(target, maxMatches)
    const baseline = await baselineRtt(target)
    log(`Round trip from this machine: ${Math.round(baseline)} ms`)
    const results: RunSummary['results'] = []
    for (const matches of args.matches) {
      current = new MatchCountRun(args, target, fixtures, matches)
      await current.start()
      const r = await searchLimit(v => current!.step(v, log), args.maxViewers)
      await current.stop()
      results.push({ matches, ...r, probes: current.probes })
      current = null
      log(`${matches} match${matches === 1 ? '' : 'es'}: ${r.best === null ? 'fails at 25 viewers' : `good up to ${r.best} viewers each`}`)
      // A scorer that cannot save even at the smallest load: more matches only says the same thing louder.
      if (r.best === null && r.lastReasons.some(x => /save/.test(x))) { log('Scoring itself failed; skipping larger match counts.'); break }
    }
    const date = new Date().toISOString().slice(0, 10)
    const commit = (() => { try { return execSync('git rev-parse --short HEAD').toString().trim() } catch { return 'unknown' } })()
    const { markdown, json } = renderReport({ args, target, commit, date, baselineRttMs: baseline, results })
    mkdirSync(args.out, { recursive: true })
    const base = join(args.out, `${date}-${new URL(target.siteUrl).host.replace(/[^a-z0-9.-]/gi, '_')}`)
    writeFileSync(`${base}.md`, markdown)
    writeFileSync(`${base}.json`, json)
    log(`Report: ${base}.md`)
  } finally {
    if (!stopping) {
      await current?.stop().catch(() => undefined)
      await tidy(target)
    }
  }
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
