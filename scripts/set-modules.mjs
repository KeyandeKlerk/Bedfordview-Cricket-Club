#!/usr/bin/env node
// Make a live client's modules match its manifest. Dry run by default: reads the client and prints the difference.
//
//   SUPABASE_ACCESS_TOKEN=… npm run fleet:modules -- fleet/clubs/<slug>.json
//   PROVISION_CONFIRM=<slug> SUPABASE_ACCESS_TOKEN=… npm run fleet:modules -- fleet/clubs/<slug>.json --apply
import { readFileSync } from 'node:fs'
import { fetchHttp, validateManifest } from './lib/provision.mjs'
import { setModules } from './lib/set-modules.mjs'

const args = process.argv.slice(2)
const file = args.find((a) => !a.startsWith('--'))
const unknown = args.filter((a) => a.startsWith('--') && a !== '--apply')
if (!file || unknown.length) { console.error('usage: set-modules.mjs <manifest.json> [--apply]'); process.exit(2) }

const m = JSON.parse(readFileSync(file, 'utf8'))
const errs = validateManifest(m)
if (errs.length) { console.error(`Invalid manifest ${file}:\n  - ${errs.join('\n  - ')}`); process.exit(2) }

setModules(m, { http: fetchHttp(), env: process.env, apply: args.includes('--apply') })
  .catch((e) => { console.error(`Failed: ${e.message}`); process.exit(1) })
