// scripts/lib/backup.mjs — nightly logical backups of every club database (P3-8).
//
// Per club: `supabase db dump` of roles, schema and data (the Supabase-documented trio that restores into a fresh
// project) plus the migration history (so later `db push` runs only new migrations, and the restore can re-create
// the pg_cron jobs from it), packed into one tar.gz and encrypted with age to the operator's public key; the
// plaintext is removed. Restore: scripts/restore-club.mjs and docs/RESTORE_RUNBOOK.md.
// Unlike a fleet rollout, a failing club does not stop the others: every club is attempted and failures reported.
// Secrets: SUPABASE_DB_URL_<SLUG> (session pooler URL) and BACKUP_AGE_RECIPIENT (age public key).

import path from 'node:path'
import { envSuffix } from './provision.mjs'

/** Storage tables a restore cannot write (managed by the platform); the restore drill found the third name. */
export const DATA_EXCLUDES = ['storage.buckets_vectors', 'storage.vectors_indexes', 'storage.vector_indexes']

/** UTC timestamp for file names: 20261203T010000Z. */
export const stamp = (d = new Date()) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')

/**
 * The commands per club, in order. Pure: callers print them (dry run) or execute them.
 * @returns {{ club: string, file: string, steps: { label: string, cmd: string, args: string[] }[] }[]}
 */
export function planBackups(clubs, { secrets = {}, outDir, at = stamp(), requireSecrets = false }) {
  const need = (k, club) => {
    const v = secrets[k]
    if (!v && requireSecrets) throw new Error(`${club}: secret ${k} is not set`)
    return v ?? `<${k}>`
  }
  return clubs.map((c) => {
    const url = need(`SUPABASE_DB_URL_${envSuffix(c)}`, c.slug)
    const recipient = need('BACKUP_AGE_RECIPIENT', c.slug)
    const name = `${c.slug}-${at}`
    const dir = path.join(outDir, name)
    const tarball = path.join(outDir, `${name}.tar.gz`)
    const file = `${tarball}.age`
    const dump = (out, extra) => ({ cmd: 'supabase', args: ['db', 'dump', '--db-url', url, '-f', path.join(dir, out), ...extra] })
    return {
      club: c.slug,
      file,
      steps: [
        { label: 'mkdir', cmd: 'mkdir', args: ['-p', dir] },
        { label: 'roles', ...dump('roles.sql', ['--role-only']) },
        { label: 'schema', ...dump('schema.sql', []) },
        { label: 'data', ...dump('data.sql', ['--use-copy', '--data-only', ...DATA_EXCLUDES.flatMap((t) => ['-x', t])]) },
        { label: 'history', ...dump('history.sql', ['--use-copy', '--data-only', '-s', 'supabase_migrations']) },
        { label: 'pack', cmd: 'tar', args: ['-czf', tarball, '-C', outDir, name] },
        { label: 'encrypt', cmd: 'age', args: ['-r', recipient, '-o', file, tarball] },
        { label: 'remove plaintext', cmd: 'rm', args: ['-rf', dir, tarball] },
      ],
    }
  })
}

/** Secrets in printed commands are masked (connection strings always). */
export function describeStep(club, step, secrets = {}) {
  const values = Object.values(secrets).filter((v) => typeof v === 'string' && v.length >= 8)
  const mask = (a) => (values.includes(a) || /^postgres(ql)?:\/\//.test(a) ? '***' : a)
  return `[${club} · ${step.label}] ${step.cmd} ${step.args.map(mask).join(' ')}`
}

/**
 * Runs every club; within a club, stops at its first failure and removes any plaintext it left behind.
 * Returns the encrypted files written and the clubs that failed.
 */
export async function runBackups(plans, { run, log = console.log, secrets = {} }) {
  const written = []
  const failed = []
  for (const p of plans) {
    let ok = true
    for (const s of p.steps) {
      log(describeStep(p.club, s, secrets))
      try {
        await run(s.cmd, s.args)
      } catch (e) {
        log(`FAILED: ${p.club} ${s.label} (${e.message}); continuing with the next club.`)
        failed.push({ club: p.club, step: s.label })
        ok = false
        const cleanup = p.steps.find((x) => x.label === 'remove plaintext')
        if (cleanup) await run(cleanup.cmd, cleanup.args).catch(() => {})
        break
      }
    }
    if (ok) written.push(p.file)
  }
  return { written, failed }
}
