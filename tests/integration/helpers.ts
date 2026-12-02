import { execSync } from 'node:child_process'
import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/database.types'
import type { Db } from '@/lib/db/types'

export type Persona = 'admin' | 'coach' | 'scorer' | 'shop' | 'player' | 'guardian'

type Env = { url: string; anon: string; service: string }
let cached: Env | undefined

function env(): Env {
  if (cached) return cached
  let url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL
  let anon = process.env.SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  let service = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !anon || !service) {
    const out = execSync('npx supabase status -o env', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
    const m = new Map<string, string>()
    for (const line of out.split('\n')) {
      const x = line.match(/^([A-Z_0-9]+)="?(.*?)"?$/)
      if (x) m.set(x[1], x[2])
    }
    url ??= m.get('API_URL')
    anon ??= m.get('ANON_KEY')
    service ??= m.get('SERVICE_ROLE_KEY')
  }
  if (!url || !anon || !service) throw new Error('Local Supabase not running (npm run db:start)')
  return (cached = { url, anon, service })
}

const opts = { auth: { persistSession: false, autoRefreshToken: false } }

export function anonDb(): Db {
  const e = env()
  return createClient<Database>(e.url, e.anon, opts)
}

export function serviceDb(): Db {
  const e = env()
  return createClient<Database>(e.url, e.service, opts)
}

export async function signInAs(persona: Persona): Promise<Db> {
  const db = anonDb()
  const { error } = await db.auth.signInWithPassword({ email: `${persona}@local.test`, password: 'Password123!' })
  if (error) throw new Error(`signInAs(${persona}): ${error.message}`)
  return db
}

/** Anon client that sends fixed request headers (e.g. a client-IP header for rate-limit tests). */
export function anonDbWithHeaders(headers: Record<string, string>): Db {
  const e = env()
  return createClient<Database>(e.url, e.anon, { ...opts, global: { headers } })
}

/** Populates process.env so `createAdminDb()` (lib/supabase/admin.ts) works in integration tests. */
export function loadAdminEnv(): void {
  const e = env()
  process.env.NEXT_PUBLIC_SUPABASE_URL ??= e.url
  process.env.SUPABASE_SERVICE_ROLE_KEY ??= e.service
  process.env.NEXT_PUBLIC_SITE_URL ??= 'http://localhost:3000'
}
