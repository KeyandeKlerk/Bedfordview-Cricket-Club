// scripts/lib/provision.mjs — provisioning core for one club deployment (P3-2, P3-11).
//
// One club = one Supabase project + one Vercel project (no git link: deploys are staged by the fleet workflow).
// Every step is idempotent: `check` finds existing state, `apply` creates what is missing. The planner never
// touches the network; the executor takes injected `http` and `run` so tests drive it with fakes.

import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { BUNDLES, KNOWN_FEATURES, isBundle, missingNeeds, resolveFeatures } from './modules.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
export const SUPABASE_API = 'https://api.supabase.com'
export const VERCEL_API = 'https://api.vercel.com'
export { KNOWN_FEATURES }

// ── Manifest ────────────────────────────────────────────────────────────────

/**
 * @typedef {object} ClubManifest
 * @property {string} slug            lowercase a-z0-9-, 3–30 chars; names the Supabase and Vercel projects
 * @property {string} name
 * @property {string} shortName
 * @property {string} orderRefPrefix  A-Z0-9, 2–8 chars
 * @property {string} adminEmail
 * @property {'canary'|'general'} rollout
 * @property {string} [domain]        custom domain (P3-11), or a free <name>.vercel.app; defaults to <project>.vercel.app
 * @property {string} [primaryColour]
 * @property {'club'|'school'} [clientType]  the words the site uses (default club)
 * @property {{ plan: string, bundle?: string, features?: Record<string, boolean>, trialDays?: number }} entitlements
 *   `bundle` (scripts/lib/modules.mjs) fills in every module; `features` overrides it, or lists them all without one
 * @property {{ organizationId: string, region: string }} supabase
 * @property {{ teamId?: string }} [vercel]
 * @property {string} [operatorContactEmail]
 * @property {boolean} [demo] a demo deployment: is_demo flag + DEPLOYMENT_KIND=demo (nightly reset, P3-5)
 * @property {boolean} [cspReportOnly] send the CSP report-only (default true for a new club's first rollout)
 * @property {{ host: string, port: number, user: string, senderName: string, adminEmail: string }} [smtp]
 *   per-club email sender; the password comes from env SMTP_PASS_<SLUG> (never in the manifest)
 * @property {{ from: string }} [email] transactional email via Resend (P4-1), e.g. "Riverside CC <noreply@riverside.example>"
 *   (the domain must be verified in Resend). The key comes from env RESEND_API_KEY_<SLUG>; without an `smtp` block the
 *   same key also sends the auth emails through Resend's SMTP relay.
 */

const SLUG = /^[a-z0-9](?:[a-z0-9-]{1,28})[a-z0-9]$/
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const DOMAIN = /^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/

/** Returns a list of problems (empty when valid). */
export function validateManifest(m) {
  const errs = []
  const req = (cond, msg) => { if (!cond) errs.push(msg) }
  if (!m || typeof m !== 'object') return ['manifest must be a JSON object']
  req(typeof m.slug === 'string' && SLUG.test(m.slug), 'slug: lowercase a-z, 0-9 and -, 3–30 chars')
  req(typeof m.name === 'string' && m.name.trim().length > 0, 'name is required')
  req(typeof m.shortName === 'string' && m.shortName.trim().length > 0 && m.shortName.length <= 10, 'shortName: 1–10 chars')
  req(typeof m.orderRefPrefix === 'string' && /^[A-Z0-9]{2,8}$/.test(m.orderRefPrefix), 'orderRefPrefix: A-Z0-9, 2–8 chars')
  req(typeof m.adminEmail === 'string' && EMAIL.test(m.adminEmail), 'adminEmail must be an email')
  req(m.rollout === 'canary' || m.rollout === 'general', "rollout: 'canary' or 'general'")
  if (m.domain !== undefined) req(typeof m.domain === 'string' && DOMAIN.test(m.domain), 'domain must be a lowercase hostname')
  if (m.primaryColour !== undefined) req(/^#[0-9a-fA-F]{6}$/.test(m.primaryColour), 'primaryColour must be #rrggbb')
  if (m.clientType !== undefined) req(m.clientType === 'club' || m.clientType === 'school', "clientType: 'club' or 'school'")
  if (m.operatorContactEmail !== undefined) req(EMAIL.test(m.operatorContactEmail), 'operatorContactEmail must be an email')
  if (m.demo !== undefined) req(typeof m.demo === 'boolean', 'demo must be true/false')
  if (m.siteUrl !== undefined) req(typeof m.siteUrl === 'string' && /^https?:\/\/[^\s/]+$/.test(m.siteUrl), 'siteUrl: http(s)://host[:port], no path')
  const ent = m.entitlements
  req(ent && typeof ent.plan === 'string' && ent.plan.length > 0, 'entitlements.plan is required')
  for (const k of Object.keys(ent ?? {})) {
    req(['plan', 'bundle', 'features', 'trialDays'].includes(k), `entitlements: unknown key "${k}"`)
  }
  if (ent?.bundle !== undefined) {
    req(isBundle(ent.bundle), `entitlements.bundle: unknown bundle "${ent.bundle}" (${Object.keys(BUNDLES).join(', ')})`)
  }
  for (const [k, v] of Object.entries(ent?.features ?? {})) {
    req(KNOWN_FEATURES.includes(k), `entitlements.features: unknown feature "${k}"`)
    req(typeof v === 'boolean', `entitlements.features.${k} must be true/false`)
  }
  for (const n of ent ? missingNeeds(resolveFeatures(ent)) : []) errs.push(`entitlements: ${n.key} needs ${n.needs}`)
  // Without a bundle nothing is assumed: a module left out would silently be off.
  if (ent?.bundle === undefined) {
    if (!ent?.features) errs.push('entitlements.features is required: name a bundle or every module')
    else for (const k of KNOWN_FEATURES) req(k in ent.features, `entitlements.features.${k} must be stated (true/false)`)
  }
  req(m.supabase && typeof m.supabase.organizationId === 'string' && m.supabase.organizationId.length > 0, 'supabase.organizationId is required')
  req(m.supabase && typeof m.supabase.region === 'string' && m.supabase.region.length > 0, 'supabase.region is required')
  if (m.smtp !== undefined) {
    const s = m.smtp
    req(s && typeof s.host === 'string' && Number.isInteger(s.port) && typeof s.user === 'string'
      && typeof s.senderName === 'string' && EMAIL.test(s.adminEmail ?? ''), 'smtp: host, port, user, senderName, adminEmail')
  }
  if (m.email !== undefined) {
    const from = m.email?.from
    const addr = typeof from === 'string' ? (from.match(/<([^<>]+)>\s*$/)?.[1] ?? from).trim() : ''
    req(EMAIL.test(addr), 'email.from: "Name <address>" or an address')
  }
  return errs
}

/** Resend's SMTP relay for auth emails, when the club has `email` but no explicit `smtp`. */
export function smtpFor(m) {
  if (m.smtp) return { ...m.smtp, passEnv: `SMTP_PASS_${envSuffix(m)}` }
  if (!m.email) return null
  const addr = (m.email.from.match(/<([^<>]+)>\s*$/)?.[1] ?? m.email.from).trim()
  const name = m.email.from.match(/^\s*"?([^"<]*?)"?\s*</)?.[1]?.trim() || m.name
  return { host: 'smtp.resend.com', port: 465, user: 'resend', senderName: name, adminEmail: addr, passEnv: `RESEND_API_KEY_${envSuffix(m)}` }
}

export const projectName = (m) => `cc-${m.slug}`
// `siteUrl` overrides (a trial run locally against a hosted project uses http://localhost:3000).
// The hostname the club is served on: its custom domain, else <project>.vercel.app. Vercel only gives a project that
// name when nobody else holds it, so provisioning attaches it explicitly and stops if it is taken (set `domain` to a
// free <name>.vercel.app then) — otherwise auth links would point at someone else's site.
export const publicHost = (m) => m.domain ?? `${projectName(m)}.vercel.app`
export const siteUrl = (m) => m.siteUrl ?? `https://${publicHost(m)}`
export const envSuffix = (m) => m.slug.toUpperCase().replace(/-/g, '_')

// ── Auth config (mirrors supabase/config.jsonc so hosted auth never drifts from local) ──

// Strips line and block comments outside strings (URLs inside strings keep their //).
export function stripJsonComments(src) {
  let out = '', i = 0, inStr = false
  while (i < src.length) {
    const c = src[i], n = src[i + 1]
    if (inStr) {
      out += c
      if (c === '\\') { out += n ?? ''; i += 2; continue }
      if (c === '"') inStr = false
      i++
    } else if (c === '"') { inStr = true; out += c; i++ }
    else if (c === '/' && n === '/') { while (i < src.length && src[i] !== '\n') i++ }
    else if (c === '/' && n === '*') { i += 2; while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) i++; i += 2 }
    else { out += c; i++ }
  }
  return out.replace(/,(\s*[}\]])/g, '$1')
}

const PASSWORD_CHARS = {
  letters_digits: 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ:0123456789',
  lower_upper_letters_digits: 'abcdefghijklmnopqrstuvwxyz:ABCDEFGHIJKLMNOPQRSTUVWXYZ:0123456789',
  lower_upper_letters_digits_symbols: 'abcdefghijklmnopqrstuvwxyz:ABCDEFGHIJKLMNOPQRSTUVWXYZ:0123456789:!@#$%^&*()_+-=[]{};\'\\\\:"|<>?,./`~',
}

/**
 * Management API auth config for a club, from supabase/config.jsonc plus the club's URLs and SMTP.
 * @param {ClubManifest} m
 * @param {{ configPath?: string, env?: Record<string, string | undefined> }} [opts]
 */
export function authConfigFor(m, { configPath = path.join(ROOT, 'supabase/config.jsonc'), env = process.env } = {}) {
  const auth = JSON.parse(stripJsonComments(readFileSync(configPath, 'utf8'))).auth
  const site = siteUrl(m)
  const cfg = {
    site_url: site,
    uri_allow_list: [`${site}/**`].join(','),
    jwt_exp: auth.jwt_expiry,
    disable_signup: !auth.enable_signup,
    external_anonymous_users_enabled: auth.enable_anonymous_sign_ins,
    password_min_length: auth.minimum_password_length,
    password_required_characters: PASSWORD_CHARS[auth.password_requirements] ?? '',
    refresh_token_rotation_enabled: auth.enable_refresh_token_rotation,
    security_refresh_token_reuse_interval: auth.refresh_token_reuse_interval,
    mailer_autoconfirm: !auth.email.enable_confirmations,
    mailer_secure_email_change_enabled: auth.email.double_confirm_changes,
    security_update_password_require_reauthentication: auth.email.secure_password_change,
    mfa_totp_enroll_enabled: auth.mfa.totp.enroll_enabled,
    mfa_totp_verify_enabled: auth.mfa.totp.verify_enabled,
  }
  const smtp = smtpFor(m)
  if (smtp) {
    const pass = env[smtp.passEnv]
    if (!pass) throw new Error(`SMTP configured but env ${smtp.passEnv} is not set`)
    Object.assign(cfg, {
      smtp_host: smtp.host, smtp_port: String(smtp.port), smtp_user: smtp.user, smtp_pass: pass,
      smtp_admin_email: smtp.adminEmail, smtp_sender_name: smtp.senderName,
    })
    // Email templates from config.jsonc (auth.email.template.<kind>): subject + HTML from content_path. Hosted
    // projects refuse custom templates on Supabase's default mailer (entitlement_required), so only with SMTP;
    // without it admin invites use the default link, which /auth/confirm cannot complete (trial projects only).
    for (const [kind, t] of Object.entries(auth.email.template ?? {})) {
      if (t.subject) cfg[`mailer_subjects_${kind}`] = t.subject
      if (t.content_path) cfg[`mailer_templates_${kind}_content`] = readFileSync(path.join(path.dirname(configPath), '..', t.content_path), 'utf8')
    }
  }
  return cfg
}

/** bootstrap_club settings (strict keys; see supabase/migrations/…_club.sql). */
export function bootstrapSettings(m, now = new Date()) {
  const trialDays = m.entitlements.trialDays ?? 30
  return {
    name: m.name, short_name: m.shortName, order_ref_prefix: m.orderRefPrefix,
    ...(m.primaryColour ? { primary_colour: m.primaryColour } : {}),
    ...(m.clientType ? { client_type: m.clientType } : {}),
    require_admin_mfa: true,
    entitlements: {
      plan: m.entitlements.plan, features: resolveFeatures(m.entitlements), billing_status: 'trial',
      trial_ends_at: new Date(now.getTime() + trialDays * 86400_000).toISOString(),
    },
  }
}

/** A SQL literal that cannot be broken out of: dollar-quoted with a random tag. */
export function dollarQuote(text) {
  let tag
  do { tag = `q${randomBytes(6).toString('hex')}` } while (text.includes(`$${tag}$`))
  return `$${tag}$${text}$${tag}$`
}

/** Turns on transactional email (private.configure_email; the key goes to Vault, never to disk). */
export function emailSql(m, apiKey) {
  if (!m.email) throw new Error('manifest has no email block')
  if (!apiKey) throw new Error(`env RESEND_API_KEY_${envSuffix(m)} is required for email`)
  return `select private.configure_email('resend', ${dollarQuote(m.email.from)}, ${dollarQuote(apiKey)}, ${dollarQuote(siteUrl(m))});`
}

export function bootstrapSql(settings, adminUserId) {
  if (!/^[0-9a-f-]{36}$/i.test(adminUserId)) throw new Error('admin user id must be a uuid')
  return `select private.bootstrap_club(${dollarQuote(JSON.stringify(settings))}::jsonb, '${adminUserId}'::uuid);`
}

/** Vercel env vars for the club (secrets typed `sensitive`, production only). `fleet.sentryDsn` is shared. */
export function vercelEnv(m, keys, fleet = {}) {
  const all = ['production', 'preview']
  const vars = [
    { key: 'NEXT_PUBLIC_SUPABASE_URL', value: keys.url, type: 'plain', target: all },
    { key: 'NEXT_PUBLIC_SUPABASE_ANON_KEY', value: keys.anon, type: 'plain', target: all },
    { key: 'SUPABASE_SERVICE_ROLE_KEY', value: keys.serviceRole, type: 'sensitive', target: ['production'] },
    { key: 'NEXT_PUBLIC_SITE_URL', value: siteUrl(m), type: 'plain', target: all },
    // Tags every Sentry event with the club (P3-7); the DSN itself is shared fleet config.
    { key: 'NEXT_PUBLIC_CLUB_SLUG', value: m.slug, type: 'plain', target: all },
  ]
  if (m.operatorContactEmail) vars.push({ key: 'NEXT_PUBLIC_OPERATOR_CONTACT_EMAIL', value: m.operatorContactEmail, type: 'plain', target: all })
  if (fleet.sentryDsn) vars.push({ key: 'NEXT_PUBLIC_SENTRY_DSN', value: fleet.sentryDsn, type: 'plain', target: all })
  if (m.demo) vars.push({ key: 'DEPLOYMENT_KIND', value: 'demo', type: 'plain', target: all })
  if (m.cspReportOnly ?? true) vars.push({ key: 'CSP_REPORT_ONLY', value: '1', type: 'plain', target: all })
  return vars
}

// ── Steps ───────────────────────────────────────────────────────────────────

/**
 * @typedef {object} Ctx
 * @property {ClubManifest} m
 * @property {(method: string, url: string, opts?: { token?: string, body?: unknown, ok404?: boolean }) => Promise<any>} http
 * @property {(cmd: string, args: string[], opts?: { env?: Record<string,string> }) => Promise<void>} run
 * @property {Record<string, string|undefined>} env
 * @property {(ms: number) => Promise<void>} sleep
 * @property {(msg: string) => void} log
 * @property {Record<string, any>} state  values discovered by earlier steps (ref, keys, ids)
 */

const sb = (ctx) => ({ token: ctx.env.SUPABASE_ACCESS_TOKEN })
const vc = (ctx) => ({ token: ctx.env.VERCEL_TOKEN })
const team = (ctx) => (ctx.m.vercel?.teamId ? `teamId=${encodeURIComponent(ctx.m.vercel.teamId)}` : '')
const q = (...parts) => { const s = parts.filter(Boolean).join('&'); return s ? `?${s}` : '' }

export function generateDbPassword() {
  return randomBytes(24).toString('base64url')
}

/** Ordered, idempotent steps. `describe` is all a dry run prints. */
export function planSteps(m) {
  const name = projectName(m)
  const steps = [
    {
      id: 'supabase.project',
      describe: `Supabase project "${name}" in ${m.supabase.region} (org ${m.supabase.organizationId}): find, or create with a generated database password`,
      async apply(ctx) {
        const projects = await ctx.http('GET', `${SUPABASE_API}/v1/projects`, sb(ctx))
        const found = projects.find((p) => p.name === name)
        if (found) {
          ctx.state.ref = found.id
          ctx.state.dbPassword = ctx.env[`SUPABASE_DB_PASSWORD_${envSuffix(m)}`]
          if (!ctx.state.dbPassword) throw new Error(`Project ${name} exists: set SUPABASE_DB_PASSWORD_${envSuffix(m)} to re-run migrations`)
          return 'exists'
        }
        const dbPassword = generateDbPassword()
        const created = await ctx.http('POST', `${SUPABASE_API}/v1/projects`, {
          ...sb(ctx), body: { name, organization_id: m.supabase.organizationId, region: m.supabase.region, db_pass: dbPassword },
        })
        ctx.state.ref = created.id
        ctx.state.dbPassword = dbPassword
        ctx.log(`  database password generated; store it as SUPABASE_DB_PASSWORD_${envSuffix(m)} (shown once, never written to disk):`)
        ctx.log(`  ${dbPassword}`)
        return 'created'
      },
    },
    {
      id: 'supabase.healthy',
      describe: 'Wait until the project reports ACTIVE_HEALTHY',
      async apply(ctx) {
        for (let i = 0; i < 90; i++) {
          const p = await ctx.http('GET', `${SUPABASE_API}/v1/projects/${ctx.state.ref}`, sb(ctx))
          if (p.status === 'ACTIVE_HEALTHY') return 'healthy'
          await ctx.sleep(10_000)
        }
        throw new Error('project did not become healthy within 15 minutes')
      },
    },
    {
      id: 'supabase.keys',
      describe: 'Read the project URL, anon and service-role keys (kept in memory only)',
      async apply(ctx) {
        const keys = await ctx.http('GET', `${SUPABASE_API}/v1/projects/${ctx.state.ref}/api-keys?reveal=true`, sb(ctx))
        const pick = (n) => keys.find((k) => k.name === n)?.api_key
        ctx.state.keys = { url: `https://${ctx.state.ref}.supabase.co`, anon: pick('anon'), serviceRole: pick('service_role') }
        if (!ctx.state.keys.anon || !ctx.state.keys.serviceRole) throw new Error('anon/service_role keys not returned')
        return 'read'
      },
    },
    {
      id: 'supabase.auth',
      describe: `Auth settings from supabase/config.jsonc; site URL ${siteUrl(m)}${smtpFor(m) ? `; SMTP sender ${smtpFor(m).senderName} <${smtpFor(m).adminEmail}> via ${smtpFor(m).host}` : ''}`,
      async apply(ctx) {
        await ctx.http('PATCH', `${SUPABASE_API}/v1/projects/${ctx.state.ref}/config/auth`, { ...sb(ctx), body: authConfigFor(m, { env: ctx.env }) })
        return 'applied'
      },
    },
    {
      id: 'supabase.migrate',
      describe: 'Apply migrations: supabase link + supabase db push (CLI)',
      async apply(ctx) {
        const env = { SUPABASE_ACCESS_TOKEN: ctx.env.SUPABASE_ACCESS_TOKEN, SUPABASE_DB_PASSWORD: ctx.state.dbPassword }
        await ctx.run('supabase', ['link', '--project-ref', ctx.state.ref], { env })
        // --yes: the CLI refuses hosted changes from a non-interactive run without it; PROVISION_CONFIRM is the consent.
        await ctx.run('supabase', ['db', 'push', '--remote', '--yes'], { env })
        return 'pushed'
      },
    },
    {
      id: 'supabase.admin',
      describe: `First admin ${m.adminEmail}: find, or invite (they set a password from the email)`,
      async apply(ctx) {
        const { url, serviceRole } = ctx.state.keys
        const auth = { token: serviceRole, apikey: serviceRole }
        for (let page = 1; page <= 20; page++) {
          const res = await ctx.http('GET', `${url}/auth/v1/admin/users?page=${page}&per_page=100`, auth)
          const hit = res.users?.find((u) => u.email?.toLowerCase() === m.adminEmail.toLowerCase())
          if (hit) { ctx.state.adminUserId = hit.id; return 'exists' }
          if (!res.users || res.users.length < 100) break
        }
        const invited = await ctx.http('POST', `${url}/auth/v1/invite`, {
          ...auth, body: { email: m.adminEmail, data: {}, redirect_to: `${siteUrl(m)}/auth/confirm?next=/reset-password` },
        })
        ctx.state.adminUserId = invited.id
        return 'invited'
      },
    },
    {
      id: 'supabase.bootstrap',
      describe: `bootstrap_club: club settings (${m.name}, ${m.orderRefPrefix}), admin role, plan "${m.entitlements.plan}" (${Object.entries(resolveFeatures(m.entitlements)).filter(([, v]) => v).map(([k]) => k).join(', ') || 'no features'})`,
      async apply(ctx) {
        await ctx.http('POST', `${SUPABASE_API}/v1/projects/${ctx.state.ref}/database/query`, {
          ...sb(ctx), body: { query: bootstrapSql(bootstrapSettings(m), ctx.state.adminUserId) },
        })
        return 'applied'
      },
    },
    ...(m.email ? [{
      id: 'supabase.email',
      describe: `Transactional email via Resend from ${m.email.from} (key from RESEND_API_KEY_${envSuffix(m)} into Vault)`,
      async apply(ctx) {
        await ctx.http('POST', `${SUPABASE_API}/v1/projects/${ctx.state.ref}/database/query`, {
          ...sb(ctx), body: { query: emailSql(m, ctx.env[`RESEND_API_KEY_${envSuffix(m)}`]) },
        })
        return 'configured'
      },
    }] : []),
    ...(m.demo ? [{
      id: 'supabase.demo',
      describe: 'Flag the deployment as a demo (club_entitlements.is_demo): the nightly reset may wipe and re-seed it',
      async apply(ctx) {
        await ctx.http('POST', `${SUPABASE_API}/v1/projects/${ctx.state.ref}/database/query`, {
          ...sb(ctx), body: { query: 'update public.club_entitlements set is_demo = true;' },
        })
        return 'flagged'
      },
    }] : []),
    {
      id: 'vercel.project',
      describe: `Vercel project "${name}" (Next.js, no git link: the fleet workflow deploys it)`,
      async apply(ctx) {
        const found = await ctx.http('GET', `${VERCEL_API}/v9/projects/${name}${q(team(ctx))}`, { ...vc(ctx), ok404: true })
        if (found) { ctx.state.vercelProjectId = found.id; return 'exists' }
        const created = await ctx.http('POST', `${VERCEL_API}/v10/projects${q(team(ctx))}`, { ...vc(ctx), body: { name, framework: 'nextjs' } })
        ctx.state.vercelProjectId = created.id
        return 'created'
      },
    },
    {
      id: 'vercel.env',
      describe: 'Vercel env: Supabase URL/keys (service role sensitive, production only), site URL, operator contact, CSP mode',
      async apply(ctx) {
        await ctx.http('POST', `${VERCEL_API}/v10/projects/${ctx.state.vercelProjectId}/env${q('upsert=true', team(ctx))}`, {
          ...vc(ctx), body: vercelEnv(m, ctx.state.keys, { sentryDsn: ctx.env.SENTRY_DSN }),
        })
        return 'upserted'
      },
    },
  ]
  const host = publicHost(m)
  const vercelHosted = host.endsWith('.vercel.app')
  steps.push({
    id: 'vercel.domain',
    describe: vercelHosted
      ? `Domain ${host}: attach to the project (stops if another Vercel project holds it)`
      : `Custom domain ${host}: attach to the project and print the DNS records it needs`,
    async apply(ctx) {
      const project = ctx.state.vercelProjectId
      const res = await ctx.http('POST', `${VERCEL_API}/v10/projects/${project}/domains${q(team(ctx))}`, {
        ...vc(ctx), body: { name: host }, ok409: true,
      })
      if (res === null) {
        // 409 also means "in use elsewhere": only carry on if it is this project's.
        const own = await ctx.http('GET', `${VERCEL_API}/v9/projects/${project}/domains/${host}${q(team(ctx))}`, { ...vc(ctx), ok404: true })
        if (!own) throw new Error(`${host} is held by another Vercel project or account: set the manifest's "domain" to a free hostname`)
      }
      if (!vercelHosted) {
        const cfg = await ctx.http('GET', `${VERCEL_API}/v6/domains/${host}/config${q(team(ctx))}`, vc(ctx))
        if (cfg?.misconfigured) ctx.log(`  DNS for ${host} is not set up yet: point it at Vercel (A 76.76.21.21, or CNAME cname.vercel-dns.com for a subdomain)`)
      }
      return res === null ? 'exists' : 'attached'
    },
  })
  return steps
}

// ── Executor ────────────────────────────────────────────────────────────────

export function dryRun(m, log = console.log) {
  const steps = planSteps(m)
  log(`Dry run for ${m.slug} (${m.name}) — no network calls. ${steps.length} steps:`)
  steps.forEach((s, i) => log(`  ${i + 1}. [${s.id}] ${s.describe}`))
  log(`Site URL: ${siteUrl(m)}. First deploy: npm run fleet:deploy -- --club ${m.slug} (or the fleet workflow).`)
  return steps
}

/** Runs every step in order; stops at the first failure (re-running resumes, as each step is idempotent). */
export async function apply(m, deps) {
  const ctx = { m, state: {}, sleep: (ms) => new Promise((r) => setTimeout(r, ms)), log: console.log, ...deps }
  const steps = planSteps(m)
  if (deps.until && !steps.some((s) => s.id === deps.until)) throw new Error(`--until: unknown step ${deps.until}`)
  // Only the tokens the steps that will run need (an --until before the Vercel steps needs no VERCEL_TOKEN).
  const toRun = deps.until ? steps.slice(0, steps.findIndex((s) => s.id === deps.until) + 1) : steps
  const needs = ['SUPABASE_ACCESS_TOKEN', ...(toRun.some((s) => s.id.startsWith('vercel.')) ? ['VERCEL_TOKEN'] : [])]
  for (const need of needs) {
    if (!ctx.env[need]) throw new Error(`env ${need} is required for --apply`)
  }
  const results = []
  for (const step of steps) {
    ctx.log(`→ ${step.id}`)
    const outcome = await step.apply(ctx)
    results.push({ id: step.id, outcome })
    ctx.log(`  ${outcome}`)
    // A restore (docs/RESTORE_RUNBOOK.md) stops after supabase.auth: the backup brings the schema and data.
    if (step.id === deps.until) break
  }
  return { results, state: { ref: ctx.state.ref, vercelProjectId: ctx.state.vercelProjectId, adminUserId: ctx.state.adminUserId } }
}

/** fetch-based JSON client: Bearer token, JSON body, 404/409 → null when allowed. */
export function fetchHttp(fetchImpl = fetch) {
  return async (method, url, { token, apikey, body, ok404, ok409 } = {}) => {
    const res = await fetchImpl(url, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(apikey ? { apikey } : {}),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
    if ((ok404 && res.status === 404) || (ok409 && res.status === 409)) return null
    if (!res.ok) {
      const text = await res.text().catch(() => '')
      // Never echo request bodies (they carry keys); the response text is the API's own error.
      throw new Error(`${method} ${url.split('?')[0]} → ${res.status} ${text.slice(0, 300)}`)
    }
    const text = await res.text()
    return text ? JSON.parse(text) : {}
  }
}
