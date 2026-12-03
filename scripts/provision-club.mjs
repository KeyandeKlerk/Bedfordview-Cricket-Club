#!/usr/bin/env node
// Provision one club: Supabase project, auth settings, migrations, first admin, bootstrap, Vercel project, env,
// custom domain (P3-2, P3-11). Dry run by default — prints the plan and makes no network calls.
//
//   node scripts/provision-club.mjs fleet/clubs/<slug>.json            # dry run
//   PROVISION_CONFIRM=<slug> SUPABASE_ACCESS_TOKEN=… VERCEL_TOKEN=… \
//     node scripts/provision-club.mjs fleet/clubs/<slug>.json --apply   # real (idempotent; re-run resumes)
//   … --apply --until supabase.auth   # stop after a step (an empty project for a restore: docs/RESTORE_RUNBOOK.md)
//
// Secrets never touch disk. A newly generated database password is printed once: store it as
// SUPABASE_DB_PASSWORD_<SLUG> (re-runs) and the pooler URL as the fleet secret SUPABASE_DB_URL_<SLUG>.
import { readFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { apply, dryRun, fetchHttp, validateManifest } from './lib/provision.mjs'

const args = process.argv.slice(2)
const untilAt = args.indexOf('--until')
const until = untilAt >= 0 ? args[untilAt + 1] : undefined
const file = args.find((a, i) => !a.startsWith('--') && (untilAt < 0 || i !== untilAt + 1))
if (!file) { console.error('usage: provision-club.mjs <manifest.json> [--apply]'); process.exit(2) }

const m = JSON.parse(readFileSync(file, 'utf8'))
const errs = validateManifest(m)
if (errs.length) { console.error(`Invalid manifest ${file}:\n  - ${errs.join('\n  - ')}`); process.exit(2) }

if (!args.includes('--apply')) { dryRun(m); process.exit(0) }

if (process.env.PROVISION_CONFIRM !== m.slug) {
  console.error(`Refusing to apply: set PROVISION_CONFIRM=${m.slug} to confirm this is the club you mean.`)
  process.exit(2)
}

const run = (cmd, argv, { env = {} } = {}) => new Promise((resolve, reject) => {
  const p = spawn(cmd, argv, { stdio: 'inherit', env: { ...process.env, ...env } })
  p.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} ${argv[0]} exited ${code}`))))
  p.on('error', reject)
})

apply(m, { http: fetchHttp(), run, env: process.env, until })
  .then(({ state }) => console.log(`Done: ${JSON.stringify(state)}`))
  .catch((e) => { console.error(`Failed: ${e.message}\nRe-run with the same command to resume.`); process.exit(1) })
