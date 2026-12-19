import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import type { LoadtestArgs } from './args'

export type Target = { siteUrl: string; supabaseUrl: string; anonKey: string; serviceKey: string; ref: string }

type Deps = { exec?: (cmd: string) => Promise<string>; fetch?: typeof fetch; env?: Record<string, string | undefined> }

const run = promisify(execFile)
const defaultExec = async (cmd: string) => (await run('sh', ['-c', cmd], { maxBuffer: 1 << 20 })).stdout

/** Does the site's HTML, or one of its first script chunks, mention the Supabase host? */
async function siteUses(siteUrl: string, supabaseUrl: string, f: typeof fetch): Promise<boolean> {
  const host = new URL(supabaseUrl).host
  const html = await (await f(`${siteUrl}/matches`)).text()
  if (html.includes(host)) return true
  const chunks = [...html.matchAll(/src="(\/_next\/static\/[^"]+\.js)"/g)].map(m => m[1]).slice(0, 40)
  for (const c of chunks) {
    const js = await (await f(`${siteUrl}${c}`)).text()
    if (js.includes(host)) return true
  }
  return false
}

/** Works out the Supabase project, its keys (held in memory only) and checks the site really uses it. */
export async function resolveTarget(args: LoadtestArgs, deps: Deps = {}): Promise<Target> {
  const env = deps.env ?? process.env
  const exec = deps.exec ?? defaultExec
  const f = deps.fetch ?? fetch
  if (env.LOADTEST_CONFIRM !== args.ref) {
    throw new Error(`Set LOADTEST_CONFIRM=${args.ref} to run against ${args.ref}.`)
  }
  const supabaseUrl = (env.LOADTEST_SUPABASE_URL ?? `https://${args.ref}.supabase.co`).replace(/\/+$/, '')
  let anonKey = env.LOADTEST_ANON_KEY
  let serviceKey = env.LOADTEST_SERVICE_ROLE_KEY
  if (!anonKey || !serviceKey) {
    if (!/^[a-z0-9]+$/.test(args.ref)) throw new Error(`${args.ref} is not a Supabase project ref; give the keys in LOADTEST_ANON_KEY and LOADTEST_SERVICE_ROLE_KEY.`)
    const keys = JSON.parse(await exec(`npx supabase projects api-keys --project-ref ${args.ref} -o json --reveal`)) as { name: string; api_key: string }[]
    anonKey ??= keys.find(k => k.name === 'anon')?.api_key
    serviceKey ??= keys.find(k => k.name === 'service_role')?.api_key
    if (!anonKey || !serviceKey) throw new Error(`Could not read the anon and service_role keys of ${args.ref}.`)
  }
  if (!args.target) throw new Error('--target is required.')
  if (!(await siteUses(args.target, supabaseUrl, f))) throw new Error(`${args.target} does not use ${supabaseUrl}.`)
  return { siteUrl: args.target, supabaseUrl, anonKey, serviceKey, ref: args.ref }
}

/** Stops before anything is written when this machine cannot open enough connections. */
export async function preflight(_target: Target, maxSockets: number, deps: Pick<Deps, 'exec'> = {}): Promise<void> {
  const exec = deps.exec ?? defaultExec
  const raw = (await exec('ulimit -n')).trim()
  const need = maxSockets + 256
  if (raw !== 'unlimited' && Number(raw) < need) {
    throw new Error(`This machine allows ${raw} open files; the run may need ${need}. Raise the open-file limit: ulimit -n ${need}`)
  }
}
