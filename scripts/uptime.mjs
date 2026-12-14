#!/usr/bin/env node
// Uptime check (P3-7): GET https://<club host>/api/health for every manifest in fleet/clubs; exits 1 if any is down.
// No secrets needed. Run by .github/workflows/uptime.yml.   node scripts/uptime.mjs [--club <slug>]
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadManifests } from './lib/fleet.mjs'
import { checkFleet, summarize } from './lib/uptime.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const only = args.indexOf('--club') >= 0 ? args[args.indexOf('--club') + 1] : undefined

const { clubs, problems } = loadManifests(path.join(root, 'fleet/clubs'))
if (problems.length) { console.error(`Fleet manifests are invalid:\n  - ${problems.join('\n  - ')}`); process.exit(2) }
const selected = only ? clubs.filter((c) => c.slug === only) : clubs
if (selected.length === 0) { console.log('No clubs to check.'); process.exit(0) }

const { ok, text } = summarize(await checkFleet(selected))
console.log(text)
if (process.env.GITHUB_STEP_SUMMARY) {
  const { appendFileSync } = await import('node:fs')
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Uptime\n\n\`\`\`\n${text}\n\`\`\`\n`)
}
process.exit(ok ? 0 : 1)
