import 'server-only'
import { createServerClient } from '@supabase/ssr'
import { createClient } from '@supabase/supabase-js'
import { cookies } from 'next/headers'
import type { Database } from '@/lib/database.types'
import type { Db } from '@/lib/db/types'

/** Per-request server client (anon key + user session cookies; respects RLS). */
export async function createServerDb(): Promise<Db> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !key) throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY')
  const store = await cookies()
  return createServerClient<Database>(url, key, {
    global: { headers: { 'x-request-id': crypto.randomUUID() } },
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          for (const { name, value, options } of list) store.set(name, value, options)
        } catch {
          // Called from a Server Component: cookies are read-only; middleware refreshes the session.
        }
      },
    },
  }) as Db
}

/** Cookie-less anon server client for values cached across requests (never depends on who is asking). */
export function createAnonServerDb(): Db {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !key) throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY')
  return createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) as unknown as Db
}
