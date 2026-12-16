// scripts/lib/set-modules.mjs — make a live client's modules match its manifest (roadmap 1.5).

import { KNOWN_FEATURES, moduleChanges, resolveFeatures } from './modules.mjs'
import { SUPABASE_API, dollarQuote, projectName } from './provision.mjs'

const word = (on) => (on ? 'on' : 'off')

/**
 * Prints the difference; writes it only with `apply` and the slug confirmed in PROVISION_CONFIRM.
 * Only the switches are written: plan, billing status and dates are left alone.
 */
export async function setModules(m, { http, env, apply = false, log = console.log }) {
  const token = env.SUPABASE_ACCESS_TOKEN
  if (!token) throw new Error('env SUPABASE_ACCESS_TOKEN is required (a dry run reads the live client too)')
  if (apply && env.PROVISION_CONFIRM !== m.slug) {
    throw new Error(`Refusing to apply: set PROVISION_CONFIRM=${m.slug} to confirm this is the client you mean.`)
  }

  const name = projectName(m)
  const projects = await http('GET', `${SUPABASE_API}/v1/projects`, { token })
  const project = projects.find((p) => p.name === name)
  if (!project) throw new Error(`No Supabase project "${name}" for this access token`)
  const query = (sql) => http('POST', `${SUPABASE_API}/v1/projects/${project.id}/database/query`, { token, body: { query: sql } })

  const [live] = await query('select features, to_jsonb(private.known_features()) as known from public.club_entitlements;')
  if (!live) throw new Error(`${m.slug} has not been set up yet: provision it first`)
  const missing = KNOWN_FEATURES.filter((k) => !live.known.includes(k))
  if (missing.length) {
    throw new Error(`${m.slug} does not know ${missing.join(', ')} yet: apply its migrations first (npm run fleet). Nothing was changed.`)
  }

  const wanted = resolveFeatures(m.entitlements)
  const changes = moduleChanges(live.features, wanted)
  if (!changes.length) {
    log(`${m.slug} already matches its manifest. Nothing to change.`)
    return { changed: false, changes }
  }
  log(`${m.slug}:`)
  for (const c of changes) log(`  ${c.key}: ${word(c.from)} -> ${word(c.to)}`)
  if (changes.some((c) => c.from)) log('Switching off keeps the data: pages close and new work is refused until it is switched on again.')
  if (!apply) {
    log('Dry run: nothing was changed. Add --apply to change it.')
    return { changed: false, changes }
  }
  await query(`update public.club_entitlements set features = ${dollarQuote(JSON.stringify(wanted))}::jsonb;`)
  log('Changed. It takes effect on the next page load.')
  return { changed: true, changes }
}
