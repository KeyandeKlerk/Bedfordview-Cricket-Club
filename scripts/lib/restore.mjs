// scripts/lib/restore.mjs — restore one club backup into an EMPTY Supabase project (P3-8). The sequence was proven
// by a restore drill (docs/RESTORE_RUNBOOK.md): roles + schema + data in one transaction with triggers off (replica
// mode, so restored rows are not re-audited), then the migration history, then post-restore.sql, which re-creates
// the pg_cron jobs from that history and prints row counts to compare with the source.

import path from 'node:path'

/** The age decrypt + unpack + psql steps. `dir` is where the archive unpacks (it holds roles/schema/data/history.sql). */
export function planRestore({ archive, identity, workDir, dbUrl, root }) {
  const base = path.basename(archive).replace(/\.tar\.gz\.age$/, '')
  const tarball = path.join(workDir, `${base}.tar.gz`)
  const dir = path.join(workDir, base)
  const psql = (extra) => ({ cmd: 'psql', args: [dbUrl, '-X', '-v', 'ON_ERROR_STOP=1', ...extra] })
  return [
    { label: 'decrypt', cmd: 'age', args: ['-d', '-i', identity, '-o', tarball, archive] },
    { label: 'unpack', cmd: 'tar', args: ['-xzf', tarball, '-C', workDir] },
    { label: 'roles + schema + data', ...psql(['-q', '--single-transaction', '-f', path.join(dir, 'roles.sql'), '-f', path.join(dir, 'schema.sql'),
      '-c', 'SET session_replication_role = replica', '-f', path.join(dir, 'data.sql')]) },
    { label: 'migration history', ...psql(['-q', '--single-transaction', '-f', path.join(root, 'supabase/restore/pre-history.sql'), '-f', path.join(dir, 'history.sql')]) },
    { label: 'cron jobs + counts', ...psql(['-f', path.join(root, 'supabase/restore/post-restore.sql')]) },
    { label: 'remove plaintext', cmd: 'rm', args: ['-rf', dir, tarball] },
  ]
}

export function restoreGuard(env, slug) {
  if (!env.RESTORE_DB_URL) return 'Refusing: RESTORE_DB_URL (the EMPTY target project) is not set.'
  if (env.RESTORE_CONFIRM !== slug) return `Refusing: set RESTORE_CONFIRM=${slug} to confirm the target is the new, empty project for ${slug}.`
  return null
}
