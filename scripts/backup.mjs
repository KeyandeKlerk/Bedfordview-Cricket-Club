#!/usr/bin/env node
// Nightly encrypted logical backups (P3-8): every club in fleet/clubs (or one with --club). Dry run by default
// (prints the commands, secrets masked). Needs the Supabase CLI and age on PATH for --apply.
//
//   node scripts/backup.mjs [--club <slug>] [--out backups] [--apply]
// Restore: docs/RESTORE_RUNBOOK.md.
import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { clubsFor, loadManifests, secretsFrom } from './lib/fleet.mjs'
import { describeStep, planBackups, runBackups } from './lib/backup.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined }
const applyMode = args.includes('--apply')
const outDir = path.resolve(opt('--out') ?? 'backups')

const { clubs, problems } = loadManifests(path.join(root, 'fleet/clubs'))
if (problems.length) { console.error(`Fleet manifests are invalid:\n  - ${problems.join('\n  - ')}`); process.exit(2) }
const selected = clubsFor(clubs, 'all', opt('--club'))
if (selected.length === 0) { console.log('No clubs to back up.'); process.exit(0) }

const secrets = secretsFrom(process.env)
let plans
try { plans = planBackups(selected, { secrets, outDir, requireSecrets: applyMode }) } catch (e) { console.error(e.message); process.exit(2) }

if (!applyMode) {
  console.log(`Dry run — ${plans.length} club(s), no commands run:`)
  for (const p of plans) for (const s of p.steps) console.log(`  ${describeStep(p.club, s, secrets)}`)
  process.exit(0)
}

const run = (cmd, argv) => new Promise((resolve, reject) => {
  const p = spawn(cmd, argv, { stdio: 'inherit' })
  p.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`exit ${code}`))))
  p.on('error', reject)
})
const { written, failed } = await runBackups(plans, { run, secrets })
console.log(`Backups written: ${written.length}${written.length ? `\n  ${written.join('\n  ')}` : ''}`)
if (failed.length) {
  console.error(`Failed: ${failed.map((f) => `${f.club} (${f.step})`).join(', ')}`)
  process.exit(1)
}
