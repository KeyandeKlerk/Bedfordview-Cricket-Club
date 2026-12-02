#!/usr/bin/env node
/**
 * Client-bundle guard: after `next build`, fail if anything server-only leaked into the browser bundles
 * (.next/static/**\/*.js): the service-role key value (when SUPABASE_SERVICE_ROLE_KEY is set), the
 * service client factory `createAdminDb`, the env var name `SUPABASE_SERVICE_ROLE_KEY`, or Supabase
 * `auth.admin.` (service-role-only) API usage.
 *   npm run build && npm run check:bundle
 */
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const STATIC = path.join(ROOT, '.next', 'static')

if (!existsSync(STATIC)) {
  console.error('check-client-bundle: .next/static not found — run `npm run build` first.')
  process.exit(2)
}

const needles = [
  { label: 'createAdminDb', test: (s) => s.includes('createAdminDb') },
  { label: 'SUPABASE_SERVICE_ROLE_KEY', test: (s) => s.includes('SUPABASE_SERVICE_ROLE_KEY') },
  { label: 'auth.admin.', test: (s) => s.includes('auth.admin.') },
]
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
if (key && key.length >= 20) needles.push({ label: 'service-role key value', test: (s) => s.includes(key) })

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name)
    if (statSync(full).isDirectory()) walk(full, out)
    else if (name.endsWith('.js')) out.push(full)
  }
  return out
}

const files = walk(STATIC)
const hits = []
for (const file of files) {
  const src = readFileSync(file, 'utf8')
  for (const n of needles) if (n.test(src)) hits.push(`${path.relative(ROOT, file)}: ${n.label}`)
}

if (hits.length) {
  console.error(`check-client-bundle: FAIL — server-only code/secrets in client bundles:\n  ${hits.join('\n  ')}`)
  process.exit(1)
}
console.log(`check-client-bundle: OK — scanned ${files.length} client JS files for ${needles.map((n) => n.label).join(', ')}.`)
