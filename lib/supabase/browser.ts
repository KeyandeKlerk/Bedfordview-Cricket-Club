import { createBrowserClient } from '@supabase/ssr'
import type { Database } from '@/lib/database.types'
import type { Db } from '@/lib/db/types'

let instance: Db | undefined

/** Browser singleton. Each request carries a fresh x-request-id. */
export function createBrowserDb(): Db {
  if (instance) return instance
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !key) throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY')
  const client = createBrowserClient<Database>(url, key, {
    global: {
      fetch: (input, init) => {
        const headers = new Headers(init?.headers)
        headers.set('x-request-id', crypto.randomUUID())
        return fetch(input, { ...init, headers })
      },
    },
  }) as Db
  // Client components are also SSR'd, so this can run on the server. Never cache there: a module-level
  // instance would be shared across requests (and users). Server code should use createServerDb().
  if (typeof window !== 'undefined') instance = client
  return client
}
