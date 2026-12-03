#!/usr/bin/env node
// Restore a club backup into an EMPTY Supabase project (P3-8). Dry run by default; --apply needs
// RESTORE_DB_URL (target session-pooler URL) and RESTORE_CONFIRM=<slug>, plus age and psql on PATH.
//
//   node scripts/restore-club.mjs <slug> <backup.tar.gz.age> --identity <age key file> [--apply]
// Full procedure (PITR first, then this): docs/RESTORE_RUNBOOK.md.
import { mkdtempSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { planRestore, restoreGuard } from './lib/restore.mjs'
import { describeStep } from './lib/backup.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined }
const [slug, archive] = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--identity')
if (!slug || !archive || !archive.endsWith('.tar.gz.age')) {
  console.error('Usage: node scripts/restore-club.mjs <slug> <backup.tar.gz.age> --identity <age key file> [--apply]')
  process.exit(2)
}
const applyMode = args.includes('--apply')
const steps = planRestore({
  archive: path.resolve(archive), identity: opt('--identity') ?? '<age identity file>',
  workDir: applyMode ? mkdtempSync(path.join(tmpdir(), 'restore-')) : '<tmp>',
  dbUrl: process.env.RESTORE_DB_URL ?? '<RESTORE_DB_URL>', root,
})

if (!applyMode) {
  console.log(`Dry run — restoring ${path.basename(archive)} for ${slug} would run:`)
  for (const s of steps) console.log(`  ${describeStep(slug, s)}`)
  process.exit(0)
}
const refusal = restoreGuard(process.env, slug) ?? (opt('--identity') ? null : 'Refusing: --identity <age key file> is required.')
if (refusal) { console.error(refusal); process.exit(2) }

for (const s of steps) {
  console.log(describeStep(slug, s))
  const code = await new Promise((resolve) => {
    const p = spawn(s.cmd, s.args, { stdio: 'inherit' })
    p.on('exit', resolve)
    p.on('error', () => resolve(1))
  })
  if (code !== 0) { console.error(`Restore stopped at "${s.label}" (exit ${code}). See docs/RESTORE_RUNBOOK.md.`); process.exit(1) }
}
console.log('Restore complete. Finish the runbook: auth settings, email key, storage files, smoke test.')
