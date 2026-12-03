#!/usr/bin/env node
// Staged fleet rollout (P3-3): canary clubs first, then general; each club migrated then deployed; halts on the
// first failure. Dry run by default (prints the commands, secrets masked, no network).
//
//   node scripts/fleet.mjs [migrate|deploy|all] [--stage canary|general|all] [--club <slug>] [--apply]
import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { clubsFor, describeCommand, loadManifests, planFleet, runFleet, secretsFrom } from './lib/fleet.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined }
const action = ['migrate', 'deploy', 'all'].includes(args[0]) ? args[0] : 'all'
const stage = opt('--stage') ?? 'all'
if (!['canary', 'general', 'all'].includes(stage)) { console.error('--stage must be canary, general or all'); process.exit(2) }
const applyMode = args.includes('--apply')

const { clubs, problems } = loadManifests(path.join(root, 'fleet/clubs'))
if (problems.length) { console.error(`Fleet manifests are invalid:\n  - ${problems.join('\n  - ')}`); process.exit(2) }
const selected = clubsFor(clubs, stage, opt('--club'))
if (selected.length === 0) { console.log(`No clubs in stage "${stage}"${opt('--club') ? ` matching ${opt('--club')}` : ''}.`); process.exit(0) }

const secrets = secretsFrom(process.env)
const actions = action === 'all' ? ['migrate', 'deploy'] : [action]
let steps
try { steps = planFleet(selected, { actions, secrets, requireSecrets: applyMode }) } catch (e) { console.error(e.message); process.exit(2) }

if (!applyMode) {
  console.log(`Dry run (${actions.join(' + ')}, stage ${stage}) — ${selected.length} club(s), no commands run:`)
  for (const s of steps) console.log(`  ${describeCommand(s, secrets)}`)
  process.exit(0)
}

const run = (cmd, argv, { env = {} } = {}) => new Promise((resolve, reject) => {
  const p = spawn(cmd, argv, { stdio: 'inherit', env: { ...process.env, ...env } })
  p.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`exit ${code}`))))
  p.on('error', reject)
})
const result = await runFleet(steps, { run, secrets })
process.exit(result.ok ? 0 : 1)
