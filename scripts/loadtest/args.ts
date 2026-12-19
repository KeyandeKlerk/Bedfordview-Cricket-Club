/** Command-line settings for `npm run loadtest` (design: docs/superpowers/specs/2026-12-19-load-test-design.md). */

export type Thresholds = {
  screenP95Ms: number
  missedPct: number
  readErrorPct: number
  saveP95Ms: number
  loopP95Ms: number
}

export type LoadtestArgs = {
  target: string
  ref: string
  matches: number[]
  maxViewers: number
  stepMinutes: number
  ballSeconds: number
  undoRate: number
  pageLoads: boolean
  plan: string
  compute: string
  out: string
  cleanup: boolean
  /** Overs per innings of the test matches (20 = a T20; smaller only for dry runs). */
  overs: number
  thresholds: Thresholds
}

export const USAGE =
  'Usage: npm run loadtest -- --target <site url> --ref <supabase project ref> --plan <plan> --compute <size> ' +
  '[--matches 1,2,4,8] [--max-viewers 1000] [--step-minutes 3] [--ball-seconds 20] [--undo-rate 0.02] ' +
  '[--no-page-loads] [--out docs/capacity] [--overs 20] [--screen-p95 3000] [--save-p95 1000] [--missed-pct 1] ' +
  '[--read-error-pct 1] [--loop-p95 200]  |  npm run loadtest -- --ref <ref> --cleanup'

const fail = (msg: string): never => { throw new Error(`${msg}\n${USAGE}`) }

function num(flag: string, v: string | undefined, min: number, max = Infinity): number {
  const n = Number(v)
  if (v === undefined || !Number.isFinite(n) || n < min || n > max) fail(`${flag} must be a number from ${min}${max < Infinity ? ` to ${max}` : ''}.`)
  return n
}

export function parseArgs(argv: string[]): LoadtestArgs {
  const a: LoadtestArgs = {
    target: '', ref: '', matches: [1, 2, 4, 8], maxViewers: 1000, stepMinutes: 3, ballSeconds: 20, undoRate: 0.02,
    pageLoads: true, plan: '', compute: '', out: 'docs/capacity', cleanup: false, overs: 20,
    thresholds: { screenP95Ms: 3000, missedPct: 1, readErrorPct: 1, saveP95Ms: 1000, loopP95Ms: 200 },
  }
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i]
    const value = () => argv[++i]
    switch (flag) {
      case '--target': a.target = value() ?? ''; break
      case '--ref': a.ref = value() ?? ''; break
      case '--plan': a.plan = value() ?? ''; break
      case '--compute': a.compute = value() ?? ''; break
      case '--out': a.out = value() ?? ''; break
      case '--matches': {
        const list = (value() ?? '').split(',').map(s => num('--matches', s.trim(), 1, 50))
        if (list.length === 0) fail('--matches needs at least one count.')
        a.matches = list
        break
      }
      case '--max-viewers': a.maxViewers = num(flag, value(), 1); break
      case '--step-minutes': a.stepMinutes = num(flag, value(), 0.25); break
      case '--ball-seconds': a.ballSeconds = num(flag, value(), 0.05); break
      case '--undo-rate': a.undoRate = num(flag, value(), 0, 1); break
      case '--overs': a.overs = num(flag, value(), 1, 50); break
      case '--screen-p95': a.thresholds.screenP95Ms = num(flag, value(), 1); break
      case '--save-p95': a.thresholds.saveP95Ms = num(flag, value(), 1); break
      case '--missed-pct': a.thresholds.missedPct = num(flag, value(), 0, 100); break
      case '--read-error-pct': a.thresholds.readErrorPct = num(flag, value(), 0, 100); break
      case '--loop-p95': a.thresholds.loopP95Ms = num(flag, value(), 1); break
      case '--no-page-loads': a.pageLoads = false; break
      case '--cleanup': a.cleanup = true; break
      default: fail(`Unknown flag ${flag}.`)
    }
  }
  if (!a.ref) fail('--ref is required.')
  if (a.cleanup) return a
  for (const [flag, v] of [['--target', a.target], ['--plan', a.plan], ['--compute', a.compute]] as const) {
    if (!v) fail(`${flag} is required.`)
  }
  if (!/^https?:\/\//.test(a.target)) fail('--target must be a site URL (https://…).')
  a.target = a.target.replace(/\/+$/, '')
  return a
}
