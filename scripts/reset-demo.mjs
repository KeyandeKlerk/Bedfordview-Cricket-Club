#!/usr/bin/env node
// Nightly demo reset (P3-5): wipe club data and re-seed. Two guards: this script requires DEPLOYMENT_KIND=demo,
// and private.reset_demo() refuses unless club_entitlements.is_demo is set (operator-only). Dry run by default.
//
//   DEPLOYMENT_KIND=demo DEMO_DB_URL=postgresql://… node scripts/reset-demo.mjs --apply
import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

/** The psql invocations, in order. Each stops on the first error; step 1 fails on a non-demo database. */
export function resetPlan(dbUrl) {
  const psql = (extra) => ['psql', [dbUrl, '-v', 'ON_ERROR_STOP=1', '-X', '-q', ...extra]]
  return [
    { label: 'wipe (private.reset_demo)', run: psql(['-c', 'select private.reset_demo();']) },
    { label: 'seed (supabase/seed.sql)', run: psql(['-f', path.join(root, 'supabase/seed.sql')]) },
    { label: 'demo overlay (supabase/demo/after-seed.sql)', run: psql(['-f', path.join(root, 'supabase/demo/after-seed.sql')]) },
  ]
}

export function guard(env) {
  if (env.DEPLOYMENT_KIND !== 'demo') return 'Refusing: DEPLOYMENT_KIND must be "demo".'
  if (!env.DEMO_DB_URL) return 'Refusing: DEMO_DB_URL is not set.'
  return null
}

async function main() {
  const applyMode = process.argv.includes('--apply')
  const steps = resetPlan(process.env.DEMO_DB_URL ?? '<DEMO_DB_URL>')
  if (!applyMode) {
    console.log('Dry run — the reset would run:')
    for (const s of steps) console.log(`  ${s.label}`)
    return
  }
  const refusal = guard(process.env)
  if (refusal) { console.error(refusal); process.exit(2) }
  for (const s of steps) {
    console.log(`→ ${s.label}`)
    const [cmd, args] = s.run
    await new Promise((resolve, reject) => {
      const p = spawn(cmd, args, { stdio: 'inherit' })
      p.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`${s.label} failed (exit ${code})`))))
      p.on('error', reject)
    }).catch((e) => { console.error(e.message); process.exit(1) })
  }
  console.log('Demo reset complete.')
}

if (import.meta.url === `file://${process.argv[1]}`) await main()
