import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { MODULES } from '@/lib/modules'
import * as M from '../lib/modules.mjs'
import * as S from '../lib/set-modules.mjs'
import * as P from '../lib/provision.mjs'
import example from '../../fleet/example-club.json'

const all = (on: string[]) => Object.fromEntries(P.KNOWN_FEATURES.map((k: string) => [k, on.includes(k)]))
const manifest = (entitlements: object) => ({ ...structuredClone(example), entitlements: { plan: 'standard', ...entitlements } }) as never

describe('bundles', () => {
  it('only name modules that exist', () => {
    for (const keys of Object.values(M.BUNDLES)) for (const k of keys) expect(P.KNOWN_FEATURES).toContain(k)
  })
  it('each one builds on the one before it', () => {
    expect(M.BUNDLES.store).toEqual(['shop', 'memberships'])
    expect(M.BUNDLES.scoring).toEqual(['matches', 'scoring'])
    expect(M.BUNDLES.school).toEqual([...M.BUNDLES.scoring, 'team_management', 'juniors', 'media'])
    expect(M.BUNDLES.club).toEqual([...M.BUNDLES.school, 'memberships', 'shop'])
    expect([...M.BUNDLES.club_pro].sort()).toEqual([...P.KNOWN_FEATURES].sort())
  })
  it('fill in every switch, and what the manifest states itself wins', () => {
    expect(M.resolveFeatures({ bundle: 'school' })).toEqual(all(M.BUNDLES.school))
    expect(M.resolveFeatures({ bundle: 'school', features: { shop: true, media: false } })).toEqual(all(['matches', 'scoring', 'team_management', 'juniors', 'shop']))
    expect(M.resolveFeatures({ features: all(['shop']) })).toEqual(all(['shop']))
  })
  it('a manifest may name a bundle instead of listing every module', () => {
    expect(P.validateManifest(manifest({ bundle: 'club' }))).toEqual([])
    expect(P.validateManifest(manifest({ bundle: 'club', features: { analytics: true } }))).toEqual([])
    expect(P.validateManifest(manifest({ bundle: 'gold' })).join()).toMatch(/unknown bundle "gold" \(store, scoring, school, club, club_pro\)/)
    expect(P.validateManifest(manifest({ bundle: 'toString' })).join()).toMatch(/unknown bundle/)
    expect(P.validateManifest(manifest({})).join()).toMatch(/a bundle or every module/)
  })
  it('a module without what it needs is refused before anything is sent', () => {
    expect(P.validateManifest(manifest({ bundle: 'store', features: { team_management: true } })).join()).toMatch(/team_management needs matches/)
    expect(P.validateManifest(manifest({ bundle: 'club', features: { matches: false } })).join()).toMatch(/scoring needs matches.*team_management needs matches/)
    expect(P.validateManifest(manifest({ bundle: 'store', features: { matches: true } }))).toEqual([])
    for (const keys of Object.values(M.BUNDLES)) expect(M.missingNeeds(all(keys as string[]))).toEqual([])
  })
  it('needs are the ones the database enforces, and the ones the app shows', () => {
    const sql = readFileSync('supabase/migrations/20261224000100_matches_scoring_modules.sql', 'utf8')
    expect(JSON.parse(/module_needs\(\)[^$]*\$\$ select '([^']+)'/.exec(sql)![1])).toEqual(M.MODULE_NEEDS)
    expect(Object.fromEntries(MODULES.filter((x) => x.needs).map((x) => [x.key, x.needs]))).toEqual(M.MODULE_NEEDS)
  })
  it('a misspelled key beside a bundle is refused, not ignored', () => {
    expect(P.validateManifest(manifest({ bundle: 'club', feature: { analytics: true } })).join()).toMatch(/entitlements: unknown key "feature"/)
  })
  it('the example can be moved to another bundle without a leftover override', () => {
    expect(M.resolveFeatures({ ...example.entitlements, bundle: 'club_pro' })).toEqual(all(M.BUNDLES.club_pro))
  })
  it('provisioning sends the resolved switches', () => {
    expect(P.bootstrapSettings(manifest({ bundle: 'store' })).entitlements.features).toEqual(all(['shop', 'memberships']))
  })
})

describe('setModules', () => {
  const env = { SUPABASE_ACCESS_TOKEN: 'secret-token', PROVISION_CONFIRM: 'riverside' }
  const setup = (live: object | null, opts: { noProject?: boolean; known?: string[] } = {}) => {
    const queries: string[] = []
    const http = vi.fn(async (method: string, url: string, o: { body?: { query: string } } = {}) => {
      if (method === 'GET') return opts.noProject ? [] : [{ id: 'ref123', name: 'cc-riverside' }]
      queries.push(o.body!.query)
      return live ? [{ plan: 'standard', features: live, known: opts.known ?? P.KNOWN_FEATURES }] : []
    })
    const lines: string[] = []
    const run = (over: object = {}) => S.setModules(manifest({ bundle: 'school' }), { http, env, log: (s: string) => lines.push(s), ...over } as never)
    return { http, run, queries, lines, text: () => lines.join('\n'), writes: () => queries.filter((q) => /update public/i.test(q)) }
  }

  it('a dry run shows what would change, names what is switched off, and writes nothing', async () => {
    const s = setup(all(['matches', 'scoring', 'shop', 'juniors', 'media']))
    expect(await s.run()).toEqual({ changed: false, changes: [{ key: 'shop', from: true, to: false }, { key: 'team_management', from: false, to: true }] })
    expect(s.writes()).toEqual([])
    expect(s.text()).toMatch(/shop: on -> off/)
    expect(s.text()).toMatch(/team_management: off -> on/)
    expect(s.text()).toMatch(/Switching off keeps the data/)
    expect(s.text()).not.toContain('secret-token')
  })
  it('--apply writes the switches and nothing about billing', async () => {
    const s = setup(all(['shop']))
    expect((await s.run({ apply: true })).changed).toBe(true)
    expect(s.writes()).toHaveLength(1)
    expect(s.writes()[0]).toContain(JSON.stringify(all(M.BUNDLES.school)))
    expect(s.writes()[0]).not.toMatch(/billing|grace|trial/)
  })
  it('--apply needs the slug confirmed', async () => {
    const s = setup(all(['shop']))
    await expect(s.run({ apply: true, env: { SUPABASE_ACCESS_TOKEN: 'x' } })).rejects.toThrow(/PROVISION_CONFIRM=riverside/)
    expect(s.queries).toEqual([])
  })
  it('nothing to change writes nothing, even with --apply', async () => {
    const s = setup(all(M.BUNDLES.school))
    expect(await s.run({ apply: true })).toEqual({ changed: false, changes: [] })
    expect(s.writes()).toEqual([])
    expect(s.text()).toMatch(/already matches/)
  })
  it('a module the client has never heard of counts as off', async () => {
    const s = setup({ shop: true, juniors: true })
    expect((await s.run()).changes.map((c: { key: string }) => c.key)).toEqual(['matches', 'scoring', 'shop', 'team_management', 'media'])
  })
  it('stops when the client is behind on migrations', async () => {
    const s = setup(all([]), { known: ['professional_scoring', 'analytics', 'shop', 'juniors'] })
    await expect(s.run({ apply: true })).rejects.toThrow(/memberships, team_management, media.*migrat/i)
    expect(s.writes()).toEqual([])
  })
  it('stops when the client has a module this checkout does not know', async () => {
    const s = setup({ ...all(['shop']), hockey: true }, { known: [...P.KNOWN_FEATURES, 'hockey'] })
    await expect(s.run({ apply: true })).rejects.toThrow(/hockey.*checkout is older/)
    expect(s.writes()).toEqual([])
  })
  it('the write keeps any module it did not mention, and the audit log names the operator', async () => {
    const s = setup(all(['shop']))
    await s.run({ apply: true })
    expect(s.writes()[0]).toContain('features = features ||')
    expect(s.writes()[0]).toContain("set_config('app.actor_kind', 'operator', true)")
  })
  it('says where the manifest overrides its bundle', async () => {
    const s = setup(all([]))
    await S.setModules(manifest({ bundle: 'club_pro', features: { analytics: false } }), { http: s.http, env, log: (l: string) => s.lines.push(l) } as never)
    expect(s.text()).toMatch(/analytics: off \(the manifest overrides club_pro\)/)
  })
  it('the migrations message names a command for this client only', async () => {
    await expect(setup(all([]), { known: [] }).run()).rejects.toThrow(/npm run fleet -- migrate --club riverside --apply/)
  })
  it('says so when the project, the token or the club row is missing', async () => {
    await expect(setup(all([]), { noProject: true }).run()).rejects.toThrow(/No Supabase project "cc-riverside"/)
    await expect(setup(all([])).run({ env: {} })).rejects.toThrow(/SUPABASE_ACCESS_TOKEN/)
    await expect(setup(null).run()).rejects.toThrow(/not been set up/)
  })
})
