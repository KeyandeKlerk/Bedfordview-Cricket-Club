import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import * as P from '../lib/provision.mjs'
import * as F from '../lib/fleet.mjs'
import example from '../../fleet/example-club.json'

type Manifest = Parameters<typeof P.authConfigFor>[0]
// The base club has no email block (tests that need one pass it), so most cases need no Resend key.
const { email: _exampleEmail, ...exampleNoEmail } = example
void _exampleEmail
const club = (over: Record<string, unknown> = {}) => ({ ...structuredClone(exampleNoEmail), ...over }) as unknown as Manifest

describe('validateManifest', () => {
  it('the example manifest is valid', () => {
    expect(P.validateManifest(example)).toEqual([])
  })
  it('reports every problem, including unknown features and bad slugs', () => {
    const errs = P.validateManifest(club({ slug: 'Bad Slug', orderRefPrefix: 'x', entitlements: { plan: 'standard', features: { analytcs: true } } }))
    expect(errs.join('\n')).toMatch(/slug/)
    expect(errs.join('\n')).toMatch(/orderRefPrefix/)
    expect(errs.join('\n')).toMatch(/unknown feature "analytcs"/)
  })
  it('without a bundle every module must be stated: one left out would be switched off without a word', () => {
    const features = Object.fromEntries(P.KNOWN_FEATURES.filter(k => k !== 'memberships').map(k => [k, true]))
    const errs = P.validateManifest(club({ entitlements: { plan: 'standard', features } }))
    expect(errs).toEqual(['entitlements.features.memberships must be stated (true/false)'])
  })
  it('KNOWN_FEATURES matches the app allowlist', async () => {
    const { MODULES } = await import('@/lib/modules')
    expect(P.KNOWN_FEATURES).toEqual(MODULES.map(m => m.key))
  })
})

describe('derived config', () => {
  it('auth config carries the invite template (with SMTP), which links to /auth/confirm with a token_hash', () => {
    // Hosted projects refuse custom templates on the default mailer, so they only travel with SMTP.
    expect(P.authConfigFor(club())).not.toHaveProperty('mailer_templates_invite_content')
    const m = club({ smtp: { host: 'smtp.x.example', port: 587, user: 'u', senderName: 'RCC', adminEmail: 'noreply@riverside.example' } })
    const cfg = P.authConfigFor(m, { env: { SMTP_PASS_RIVERSIDE: 'p' } }) as Record<string, unknown>
    expect(cfg.mailer_subjects_invite).toBe('You have been invited')
    expect(cfg.mailer_templates_invite_content).toContain('/auth/confirm?token_hash={{ .TokenHash }}&amp;type=invite')
    expect(cfg.mailer_templates_invite_content).not.toContain('ConfirmationURL')
  })
  it('auth config mirrors supabase/config.jsonc with the club site URL', () => {
    const cfg = P.authConfigFor(club())
    expect(cfg).toMatchObject({
      site_url: 'https://riversidecricket.example',
      uri_allow_list: 'https://riversidecricket.example/**',
      mailer_autoconfirm: false,
      password_min_length: 10,
      mfa_totp_enroll_enabled: true,
      external_anonymous_users_enabled: false,
    })
    expect(cfg).not.toHaveProperty('smtp_host')
  })
  it('per-club SMTP needs its password from env, never the manifest', () => {
    const m = club({ smtp: { host: 'smtp.x.example', port: 587, user: 'u', senderName: 'RCC', adminEmail: 'noreply@riverside.example' } })
    expect(() => P.authConfigFor(m, { env: {} })).toThrow(/SMTP_PASS_RIVERSIDE/)
    expect(P.authConfigFor(m, { env: { SMTP_PASS_RIVERSIDE: 's3cret' } })).toMatchObject({ smtp_host: 'smtp.x.example', smtp_port: '587', smtp_pass: 's3cret' })
  })
  it('an email block without smtp sends auth emails through Resend SMTP with the same key', () => {
    const m = club({ email: { from: 'Riverside CC <noreply@riverside.example>' } })
    expect(() => P.authConfigFor(m, { env: {} })).toThrow(/RESEND_API_KEY_RIVERSIDE/)
    expect(P.authConfigFor(m, { env: { RESEND_API_KEY_RIVERSIDE: 're_x' } })).toMatchObject({
      smtp_host: 'smtp.resend.com', smtp_port: '465', smtp_user: 'resend', smtp_pass: 're_x',
      smtp_admin_email: 'noreply@riverside.example', smtp_sender_name: 'Riverside CC',
    })
  })
  it('email.from must hold an address', () => {
    expect(P.validateManifest(club({ email: { from: 'Riverside CC' } }))).toContain('email.from: "Name <address>" or an address')
    expect(P.validateManifest(club({ email: { from: 'noreply@riverside.example' } }))).toEqual([])
  })
  it('email SQL dollar-quotes the sender and key and needs the key', () => {
    const m = club({ email: { from: "O'Brien CC <noreply@riverside.example>" } })
    expect(() => P.emailSql(m, undefined)).toThrow(/RESEND_API_KEY_RIVERSIDE/)
    const sql = P.emailSql(m, "re_'key")
    expect(sql).toMatch(/^select private\.configure_email\('resend', \$q[0-9a-f]+\$O'Brien CC <noreply@riverside\.example>\$q[0-9a-f]+\$, \$q[0-9a-f]+\$re_'key\$q[0-9a-f]+\$, \$q[0-9a-f]+\$https:\/\/riversidecricket\.example\$q[0-9a-f]+\$\);$/)
  })
  it('site URL falls back to the Vercel project domain', () => {
    const m = club(); delete m.domain
    expect(P.siteUrl(m)).toBe('https://cc-riverside.vercel.app')
  })
  it('an explicit siteUrl overrides the domain (local trial against a hosted project)', () => {
    expect(P.siteUrl(club({ siteUrl: 'http://localhost:3000' }))).toBe('http://localhost:3000')
    expect(P.validateManifest(club({ siteUrl: 'http://localhost:3000' }))).toEqual([])
    expect(P.validateManifest(club({ siteUrl: 'localhost:3000/x' })).join()).toMatch(/siteUrl/)
  })
  it('bootstrap SQL dollar-quotes the settings so a quote in the club name cannot break out', () => {
    const sql = P.bootstrapSql(P.bootstrapSettings(club({ name: "O'Brien's $q$ CC" }), new Date('2027-01-01T00:00:00Z')), '11111111-1111-1111-1111-111111111111')
    expect(sql).toMatch(/^select private\.bootstrap_club\(\$(q[0-9a-f]{12})\$\{.*\}\$\1\$::jsonb, '11111111-1111-1111-1111-111111111111'::uuid\);$/)
    expect(sql).toContain('"trial_ends_at":"2027-01-31T00:00:00.000Z"')
    expect(() => P.bootstrapSql({}, "x'; drop table users; --")).toThrow(/uuid/)
  })
  it('the service-role key is sensitive and production-only; CSP report-only by default', () => {
    const vars = P.vercelEnv(club(), { url: 'https://ref.supabase.co', anon: 'anon', serviceRole: 'srk' })
    expect(vars.find((v: { key: string }) => v.key === 'SUPABASE_SERVICE_ROLE_KEY')).toMatchObject({ type: 'sensitive', target: ['production'] })
    expect(vars.find((v: { key: string }) => v.key === 'CSP_REPORT_ONLY')?.value).toBe('1')
    expect(P.vercelEnv(club({ cspReportOnly: false }), { url: '', anon: '', serviceRole: '' }).some((v: { key: string }) => v.key === 'CSP_REPORT_ONLY')).toBe(false)
  })
})

/** Fake Supabase + Vercel APIs recording every call. */
function fakeApis(opts: { projectExists?: boolean; adminExists?: boolean; vercelExists?: boolean; domainElsewhere?: boolean } = {}) {
  const calls: { method: string; url: string; body?: unknown }[] = []
  let polls = 0
  const http = vi.fn(async (method: string, url: string, o: { body?: unknown; ok404?: boolean; ok409?: boolean } = {}) => {
    calls.push({ method, url, body: o.body })
    const u = url.split('?')[0]
    if (method === 'GET' && u.endsWith('/v1/projects')) return opts.projectExists ? [{ id: 'ref123', name: 'cc-riverside' }] : []
    if (method === 'POST' && u.endsWith('/v1/projects')) return { id: 'ref123' }
    if (method === 'GET' && u.endsWith('/v1/projects/ref123')) return { status: ++polls > 1 ? 'ACTIVE_HEALTHY' : 'COMING_UP' }
    if (u.endsWith('/api-keys')) return [{ name: 'anon', api_key: 'anon-key' }, { name: 'service_role', api_key: 'service-key' }]
    if (u.endsWith('/config/auth')) return {}
    if (u.endsWith('/auth/v1/admin/users')) return { users: opts.adminExists ? [{ id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', email: 'Chair@Riverside.example' }] : [] }
    if (u.endsWith('/auth/v1/invite')) return { id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb' }
    if (u.endsWith('/database/query')) return []
    if (method === 'GET' && u.endsWith('/v9/projects/cc-riverside')) return opts.vercelExists ? { id: 'prj_1' } : null
    if (method === 'POST' && u.endsWith('/v10/projects')) return { id: 'prj_1' }
    if (u.endsWith('/env')) return {}
    if (u.endsWith('/domains')) return null // 409: already attached (or held elsewhere)
    if (method === 'GET' && u.includes('/v9/projects/prj_1/domains/')) return opts.domainElsewhere ? null : { name: u.split('/').pop() }
    if (u.endsWith('/config')) return { misconfigured: true }
    throw new Error(`unexpected ${method} ${url}`)
  })
  return { http, calls }
}

const ENV = { SUPABASE_ACCESS_TOKEN: 'sbp_x', VERCEL_TOKEN: 'vc_x' }

describe('apply (fake APIs)', () => {
  it('a fresh club: creates everything in order, invites the admin, bootstraps, and never logs keys', async () => {
    const { http, calls } = fakeApis()
    const run = vi.fn(async () => {})
    const logs: string[] = []
    const { results, state } = await P.apply(club(), { http, run, env: ENV, sleep: async () => {}, log: (s: string) => logs.push(s) })
    expect(results.map((r: { id: string; outcome: string }) => `${r.id}:${r.outcome}`)).toEqual([
      'supabase.project:created', 'supabase.healthy:healthy', 'supabase.keys:read', 'supabase.auth:applied',
      'supabase.migrate:pushed', 'supabase.admin:invited', 'supabase.bootstrap:applied',
      'vercel.project:created', 'vercel.env:upserted', 'vercel.domain:exists',
    ])
    expect(state).toEqual({ ref: 'ref123', vercelProjectId: 'prj_1', adminUserId: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb' })
    expect(run).toHaveBeenCalledWith('supabase', ['db', 'push', '--remote', '--yes'], expect.objectContaining({ env: expect.objectContaining({ SUPABASE_DB_PASSWORD: expect.any(String) }) }))
    const boot = calls.find((c) => c.url.endsWith('/database/query'))!.body as { query: string }
    expect(boot.query).toContain("'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'::uuid")
    expect(logs.join('\n')).not.toMatch(/service-key|anon-key/)
    expect(logs.join('\n')).toMatch(/DNS for riversidecricket.example/)
  })

  it('a re-run finds the project, admin and Vercel project instead of creating them', async () => {
    const { http, calls } = fakeApis({ projectExists: true, adminExists: true, vercelExists: true })
    const { results } = await P.apply(club(), {
      http, run: async () => {}, env: { ...ENV, SUPABASE_DB_PASSWORD_RIVERSIDE: 'pw' }, sleep: async () => {}, log: () => {},
    })
    const outcome = Object.fromEntries(results.map((r: { id: string; outcome: string }) => [r.id, r.outcome]))
    expect(outcome).toMatchObject({ 'supabase.project': 'exists', 'supabase.admin': 'exists', 'vercel.project': 'exists' })
    expect(calls.some((c) => c.method === 'POST' && c.url.endsWith('/v1/projects'))).toBe(false)
    expect(calls.some((c) => c.url.endsWith('/auth/v1/invite'))).toBe(false)
  })

  it('a domain held by another Vercel project stops provisioning (auth links would point at someone else)', async () => {
    const { http } = fakeApis({ domainElsewhere: true })
    await expect(P.apply(club(), { http, run: async () => {}, env: ENV, sleep: async () => {}, log: () => {} }))
      .rejects.toThrow(/riversidecricket.example is held by another Vercel project/)
  })

  it('without a domain, <project>.vercel.app is attached explicitly and gets no DNS hint', async () => {
    const { http, calls } = fakeApis()
    const { domain: _d, ...noDomain } = structuredClone(exampleNoEmail)
    void _d
    const logs: string[] = []
    const m = noDomain as unknown as Manifest
    await P.apply(m, { http, run: async () => {}, env: ENV, sleep: async () => {}, log: (s: string) => logs.push(s) })
    expect(P.siteUrl(m)).toBe('https://cc-riverside.vercel.app')
    expect(calls.find((c) => c.url.split('?')[0].endsWith('/domains'))?.body).toEqual({ name: 'cc-riverside.vercel.app' })
    expect(calls.some((c) => c.url.includes('/v6/domains/'))).toBe(false)
    expect(logs.join('\n')).not.toMatch(/DNS for/)
  })

  it('an existing project without its database password stops before anything else', async () => {
    const { http } = fakeApis({ projectExists: true })
    await expect(P.apply(club(), { http, run: async () => {}, env: ENV, sleep: async () => {}, log: () => {} }))
      .rejects.toThrow(/SUPABASE_DB_PASSWORD_RIVERSIDE/)
  })

  it('refuses to start without API tokens', async () => {
    await expect(P.apply(club(), { http: vi.fn(), run: vi.fn(), env: {}, log: () => {} })).rejects.toThrow(/SUPABASE_ACCESS_TOKEN/)
  })

  it('a demo club is flagged in the database and gets DEPLOYMENT_KIND=demo', async () => {
    const { http, calls } = fakeApis()
    const m = club({ demo: true })
    const { results } = await P.apply(m, { http, run: async () => {}, env: ENV, sleep: async () => {}, log: () => {} })
    expect(results.map((r: { id: string }) => r.id)).toContain('supabase.demo')
    expect(calls.some((c) => (c.body as { query?: string })?.query === 'update public.club_entitlements set is_demo = true;')).toBe(true)
    expect(P.vercelEnv(m, { url: '', anon: '', serviceRole: '' }).find((v: { key: string }) => v.key === 'DEPLOYMENT_KIND')?.value).toBe('demo')
    expect(P.validateManifest(club({ demo: 'yes' }))).toContain('demo must be true/false')
  })

  it('a club with email configures it after bootstrap, without logging the key', async () => {
    const { http, calls } = fakeApis()
    const logs: string[] = []
    const m = club({ email: { from: 'Riverside CC <noreply@riverside.example>' } })
    const { results } = await P.apply(m, {
      http, run: async () => {}, env: { ...ENV, RESEND_API_KEY_RIVERSIDE: 're_secret_123' }, sleep: async () => {}, log: (s: string) => logs.push(s),
    })
    const ids = results.map((r: { id: string }) => r.id)
    expect(ids.indexOf('supabase.email')).toBe(ids.indexOf('supabase.bootstrap') + 1)
    expect(calls.some((c) => (c.body as { query?: string })?.query?.includes('private.configure_email'))).toBe(true)
    expect(logs.join('\n')).not.toContain('re_secret_123')
  })

  it('needs VERCEL_TOKEN only when a Vercel step will run', async () => {
    const { http } = fakeApis()
    const run = vi.fn(async () => {})
    const env = { SUPABASE_ACCESS_TOKEN: 'sbp_x' }
    const { results } = await P.apply(club(), { http, run, env, sleep: async () => {}, log: () => {}, until: 'supabase.bootstrap' })
    expect(results.at(-1)?.id).toBe('supabase.bootstrap')
    await expect(P.apply(club(), { http, run, env, sleep: async () => {}, log: () => {} })).rejects.toThrow(/VERCEL_TOKEN/)
    await expect(P.apply(club(), { http, run, env: {}, sleep: async () => {}, log: () => {}, until: 'supabase.auth' })).rejects.toThrow(/SUPABASE_ACCESS_TOKEN/)
  })
  it('--until stops after the named step (an empty project for a restore)', async () => {
    const { http } = fakeApis()
    const run = vi.fn(async () => {})
    const { results } = await P.apply(club(), { http, run, env: ENV, sleep: async () => {}, log: () => {}, until: 'supabase.auth' })
    expect(results.map((r: { id: string }) => r.id)).toEqual(['supabase.project', 'supabase.healthy', 'supabase.keys', 'supabase.auth'])
    expect(run).not.toHaveBeenCalled()
    await expect(P.apply(club(), { http, run, env: ENV, sleep: async () => {}, log: () => {}, until: 'nope' })).rejects.toThrow(/unknown step/)
  })

  it('a dry run makes no calls', () => {
    const log = vi.fn()
    const steps = P.dryRun(club(), log)
    expect(steps).toHaveLength(10)
    expect(log.mock.calls[0][0]).toMatch(/no network calls/)
  })
})

describe('fleet', () => {
  function fleetDir(clubs: Record<string, unknown>[]) {
    const dir = mkdtempSync(path.join(tmpdir(), 'fleet-'))
    for (const c of clubs) writeFileSync(path.join(dir, `${c.slug}.json`), JSON.stringify(c))
    return dir
  }
  const a = club({ slug: 'alpha', rollout: 'general' })
  const b = club({ slug: 'bravo', rollout: 'canary' })
  const c = club({ slug: 'charlie', rollout: 'general' })

  it('canary clubs first, then general; a club can be targeted alone', () => {
    const { clubs, problems } = F.loadManifests(fleetDir([a, b, c]))
    expect(problems).toEqual([])
    expect(F.clubsFor(clubs, 'all').map((x: { slug: string }) => x.slug)).toEqual(['bravo', 'alpha', 'charlie'])
    expect(F.clubsFor(clubs, 'general', 'charlie').map((x: { slug: string }) => x.slug)).toEqual(['charlie'])
  })

  it('invalid manifests and misnamed files are reported, not skipped silently', () => {
    const dir = fleetDir([a])
    writeFileSync(path.join(dir, 'wrong-name.json'), JSON.stringify(club({ slug: 'delta' })))
    writeFileSync(path.join(dir, 'broken.json'), JSON.stringify({ slug: 'broken' }))
    const { problems } = F.loadManifests(dir)
    expect(problems.join('\n')).toMatch(/wrong-name.json: file name must be <slug>.json/)
    expect(problems.join('\n')).toMatch(/broken.json/)
  })

  it('each club is migrated then deployed; apply requires every secret', () => {
    const secrets = { SUPABASE_DB_URL_ALPHA: 'postgresql://u:p@h/db', VERCEL_TOKEN: 'vercel-token-1', VERCEL_ORG_ID: 'team_1' }
    const steps = F.planFleet([a], { actions: ['migrate', 'deploy'], secrets, requireSecrets: true })
    expect(steps.map((s: { label: string }) => s.label)).toEqual(['migrate', 'link', 'pull', 'build', 'deploy'])
    expect(steps[1].args).toContain('cc-alpha')
    expect(() => F.planFleet([c], { actions: ['migrate'], secrets, requireSecrets: true })).toThrow(/SUPABASE_DB_URL_CHARLIE/)
    const printed = steps.map((s: unknown) => F.describeCommand(s, secrets)).join('\n')
    expect(printed).not.toMatch(/postgresql:|u:p@h|vercel-token-1/)
    expect(steps[0].args).toEqual(['db', 'push', '--yes', '--remote=postgresql://u:p@h/db'])
  })

  it('halts at the first failure; later clubs are untouched', async () => {
    const secrets = { SUPABASE_DB_URL_BRAVO: 'postgresql://b', SUPABASE_DB_URL_ALPHA: 'postgresql://a' }
    const steps = F.planFleet([b, a], { actions: ['migrate'], secrets })
    const run = vi.fn(async (_cmd: string, args: string[]) => { if (args.includes('--remote=postgresql://b')) throw new Error('boom') })
    const res = await F.runFleet(steps, { run, log: () => {}, secrets })
    expect(res.ok).toBe(false)
    expect(res.failed.club).toBe('bravo')
    expect(run).toHaveBeenCalledTimes(1)
  })

  it('FLEET_SECRETS (the workflow toJSON(secrets)) is merged under env', () => {
    expect(F.secretsFrom({ FLEET_SECRETS: '{"A":"1","B":"2"}', B: '3' })).toMatchObject({ A: '1', B: '3' })
    expect(() => F.secretsFrom({ FLEET_SECRETS: 'nope' })).toThrow(/FLEET_SECRETS/)
  })
})

describe('client type', () => {
  it('a manifest may say club or school, and the settings carry it', () => {
    expect(P.validateManifest(club({ clientType: 'school' }))).toEqual([])
    expect(P.validateManifest(club({ clientType: 'gym' })).join()).toMatch(/clientType/)
    expect(P.bootstrapSettings(club({ clientType: 'school' }))).toMatchObject({ client_type: 'school' })
    expect(P.bootstrapSettings(club({}))).not.toHaveProperty('client_type')
  })
})
