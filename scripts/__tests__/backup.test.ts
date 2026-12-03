import { describe, expect, it, vi } from 'vitest'
import * as B from '../lib/backup.mjs'
import example from '../../fleet/example-club.json'

const club = (slug: string) => ({ ...structuredClone(example), slug })
const SECRETS = { SUPABASE_DB_URL_RIVERSIDE: 'postgresql://u:pw@host/db', SUPABASE_DB_URL_NORTH: 'postgresql://n:pw@host/db', BACKUP_AGE_RECIPIENT: 'age1recipientpublickey' }

describe('planBackups', () => {
  it('dumps roles, schema and data, packs, encrypts and removes the plaintext', () => {
    const [p] = B.planBackups([club('riverside')], { secrets: SECRETS, outDir: '/b', at: '20261203T010000Z' })
    expect(p.file).toBe('/b/riverside-20261203T010000Z.tar.gz.age')
    expect(p.steps.map((s: { label: string }) => s.label)).toEqual(['mkdir', 'roles', 'schema', 'data', 'history', 'pack', 'encrypt', 'remove plaintext'])
    expect(p.steps.find((s: { label: string }) => s.label === 'history')!.args).toEqual(expect.arrayContaining(['-s', 'supabase_migrations', '--data-only']))
    const data = p.steps.find((s: { label: string }) => s.label === 'data')
    expect(data!.args).toEqual(expect.arrayContaining(['--data-only', '--use-copy', '--db-url', SECRETS.SUPABASE_DB_URL_RIVERSIDE, 'storage.vector_indexes']))
    const enc = p.steps.find((s: { label: string }) => s.label === 'encrypt')
    expect(enc!.args).toEqual(['-r', 'age1recipientpublickey', '-o', p.file, '/b/riverside-20261203T010000Z.tar.gz'])
  })
  it('refuses to apply without secrets, and dry runs with placeholders', () => {
    expect(() => B.planBackups([club('riverside')], { secrets: {}, outDir: '/b', requireSecrets: true })).toThrow(/SUPABASE_DB_URL_RIVERSIDE/)
    const [p] = B.planBackups([club('riverside')], { secrets: {}, outDir: '/b' })
    expect(p.steps[1].args).toContain('<SUPABASE_DB_URL_RIVERSIDE>')
  })
  it('masks connection strings in printed commands', () => {
    const [p] = B.planBackups([club('riverside')], { secrets: SECRETS, outDir: '/b' })
    const line = B.describeStep('riverside', p.steps[3], SECRETS)
    expect(line).not.toContain('pw@host')
    expect(line).toContain('***')
  })
})

describe('runBackups', () => {
  it('a failing club does not stop the others, and its plaintext is removed', async () => {
    const plans = B.planBackups([club('riverside'), club('north')], { secrets: SECRETS, outDir: '/b', at: 'T' })
    const ran: string[] = []
    const run = vi.fn(async (cmd: string, args: string[]) => {
      ran.push(`${cmd} ${args.join(' ')}`)
      if (cmd === 'supabase' && args.includes(SECRETS.SUPABASE_DB_URL_RIVERSIDE) && args.includes('--data-only')) throw new Error('exit 1')
    })
    const res = await B.runBackups(plans, { run, log: () => {}, secrets: SECRETS })
    expect(res.failed).toEqual([{ club: 'riverside', step: 'data' }])
    expect(res.written).toEqual(['/b/north-T.tar.gz.age'])
    expect(ran).toContain('rm -rf /b/riverside-T /b/riverside-T.tar.gz')
    expect(ran.some((l) => l.startsWith('age') && l.includes('riverside'))).toBe(false)
  })
})
