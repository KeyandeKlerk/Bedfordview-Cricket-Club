import { describe, expect, it } from 'vitest'
import * as R from '../lib/restore.mjs'

describe('planRestore', () => {
  const steps = R.planRestore({ archive: '/b/riverside-T.tar.gz.age', identity: '/k/op.txt', workDir: '/w', dbUrl: 'postgresql://x', root: '/repo' })
  it('decrypts, unpacks, restores in the drilled order, and removes plaintext', () => {
    expect(steps.map((s: { label: string }) => s.label)).toEqual(['decrypt', 'unpack', 'roles + schema + data', 'migration history', 'cron jobs + counts', 'remove plaintext'])
    const main = steps[2].args
    expect(main).toEqual(expect.arrayContaining(['--single-transaction', '-c', 'SET session_replication_role = replica']))
    expect(main.indexOf('/w/riverside-T/schema.sql')).toBeLessThan(main.indexOf('/w/riverside-T/data.sql'))
    expect(steps[3].args).toEqual(expect.arrayContaining(['/repo/supabase/restore/pre-history.sql', '/w/riverside-T/history.sql']))
    expect(steps[5].args).toEqual(['-rf', '/w/riverside-T', '/w/riverside-T.tar.gz'])
  })
  it('needs an explicit target and confirmation', () => {
    expect(R.restoreGuard({}, 'riverside')).toMatch(/RESTORE_DB_URL/)
    expect(R.restoreGuard({ RESTORE_DB_URL: 'postgresql://x' }, 'riverside')).toMatch(/RESTORE_CONFIRM=riverside/)
    expect(R.restoreGuard({ RESTORE_DB_URL: 'postgresql://x', RESTORE_CONFIRM: 'riverside' }, 'riverside')).toBeNull()
  })
})
