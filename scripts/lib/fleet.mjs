// scripts/lib/fleet.mjs — staged rollout of migrations and app builds across every club (P3-3).
//
// Clubs come from fleet/clubs/*.json (see fleet/example-club.json). Canary clubs go first; general clubs only
// after every canary club succeeded. Within a stage, each club is migrated then deployed, and the run halts on
// the first failure. Per-club secrets come from env (or FLEET_SECRETS, the workflow's toJSON(secrets)):
//   SUPABASE_DB_URL_<SLUG>  pooler connection string for `supabase db push --remote=<url>`
//   VERCEL_TOKEN, VERCEL_ORG_ID  shared for every club's Vercel project (cc-<slug>)

import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { envSuffix, projectName, validateManifest } from './provision.mjs'

export function loadManifests(dir) {
  const files = readdirSync(dir).filter((f) => f.endsWith('.json')).sort()
  const clubs = []
  const problems = []
  for (const f of files) {
    const m = JSON.parse(readFileSync(path.join(dir, f), 'utf8'))
    const errs = validateManifest(m)
    if (errs.length) problems.push(`${f}: ${errs.join('; ')}`)
    else if (`${m.slug}.json` !== f) problems.push(`${f}: file name must be <slug>.json (${m.slug}.json)`)
    else clubs.push(m)
  }
  const slugs = clubs.map((c) => c.slug)
  for (const s of new Set(slugs)) if (slugs.filter((x) => x === s).length > 1) problems.push(`duplicate slug ${s}`)
  return { clubs, problems }
}

/** Clubs for a stage, in rollout order. 'all' = canary then general. `only` narrows to one club. */
export function clubsFor(clubs, stage, only) {
  const pick = (r) => clubs.filter((c) => c.rollout === r)
  const ordered = stage === 'canary' ? pick('canary') : stage === 'general' ? pick('general') : [...pick('canary'), ...pick('general')]
  return only ? ordered.filter((c) => c.slug === only) : ordered
}

export function secretsFrom(env) {
  let fromJson = {}
  if (env.FLEET_SECRETS) {
    try { fromJson = JSON.parse(env.FLEET_SECRETS) } catch { throw new Error('FLEET_SECRETS is not valid JSON') }
  }
  return { ...fromJson, ...env }
}

/**
 * The commands for each club, in order. Pure: callers print them (dry run) or execute them.
 * @returns {{ club: string, stage: string, label: string, cmd: string, args: string[], env: Record<string,string> }[]}
 */
export function planFleet(clubs, { actions, secrets = {}, requireSecrets = false }) {
  const out = []
  for (const c of clubs) {
    const sfx = envSuffix(c)
    const need = (k) => {
      const v = secrets[k]
      if (!v && requireSecrets) throw new Error(`${c.slug}: secret ${k} is not set`)
      return v ?? `<${k}>`
    }
    if (actions.includes('migrate')) {
      out.push({ club: c.slug, stage: c.rollout, label: 'migrate', cmd: 'supabase', args: ['db', 'push', '--yes', `--remote=${need(`SUPABASE_DB_URL_${sfx}`)}`], env: {} })
    }
    if (actions.includes('deploy')) {
      const token = need('VERCEL_TOKEN')
      const scope = need('VERCEL_ORG_ID')
      const common = ['--token', token, '--scope', scope]
      out.push(
        { club: c.slug, stage: c.rollout, label: 'link', cmd: 'vercel', args: ['link', '--yes', '--project', projectName(c), ...common], env: {} },
        { club: c.slug, stage: c.rollout, label: 'pull', cmd: 'vercel', args: ['pull', '--yes', '--environment=production', ...common], env: {} },
        { club: c.slug, stage: c.rollout, label: 'build', cmd: 'vercel', args: ['build', '--prod', ...common], env: {} },
        { club: c.slug, stage: c.rollout, label: 'deploy', cmd: 'vercel', args: ['deploy', '--prebuilt', '--prod', ...common], env: {} },
      )
    }
  }
  return out
}

/** Secrets in printed commands are masked. */
export function describeCommand(step, secrets = {}) {
  const values = Object.values(secrets).filter((v) => typeof v === 'string' && v.length >= 8)
  // Mask secrets anywhere in an argument (e.g. --remote=<db-url>), and any connection string.
  const mask = (a) => {
    let out = a
    for (const v of values) out = out.split(v).join('***')
    return out.replace(/postgres(ql)?:\/\/\S*/g, '***')
  }
  return `[${step.club} · ${step.label}] ${step.cmd} ${step.args.map(mask).join(' ')}`
}

/** Executes in order; halts at the first failure. Returns what ran and where it stopped. */
export async function runFleet(steps, { run, log = console.log, secrets = {} }) {
  const done = []
  for (const s of steps) {
    log(describeCommand(s, secrets))
    try {
      await run(s.cmd, s.args, { env: s.env })
      done.push(s)
    } catch (e) {
      log(`HALT: ${s.club} ${s.label} failed (${e.message}). Later clubs were not touched.`)
      return { ok: false, done, failed: s }
    }
  }
  return { ok: true, done, failed: null }
}
