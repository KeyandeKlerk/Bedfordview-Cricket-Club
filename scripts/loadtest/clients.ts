import { createClient } from '@supabase/supabase-js'
import WebSocket from 'ws'
import type { Database } from '@/lib/database.types'
import type { Db } from '@/lib/db/types'
import type { Target } from './target'

const opts = {
  auth: { persistSession: false, autoRefreshToken: false },
  realtime: { transport: WebSocket as never },
}

/** A visitor: anon key, its own websocket. */
export const anonClient = (t: Target): Db => createClient<Database>(t.supabaseUrl, t.anonKey, opts)

/** Setup and cleanup only. */
export const serviceClient = (t: Target): Db => createClient<Database>(t.supabaseUrl, t.serviceKey, opts)

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

/** Signs in with a password, backing off on rate limits (auth limits sign-ins per IP). */
export async function signIn(t: Target, email: string, password: string): Promise<Db> {
  const db = createClient<Database>(t.supabaseUrl, t.anonKey, { ...opts, auth: { persistSession: false, autoRefreshToken: true } })
  for (let attempt = 0; ; attempt++) {
    const { error } = await db.auth.signInWithPassword({ email, password })
    if (!error) return db
    if (error.status !== 429 || attempt >= 6) throw new Error(`Sign-in failed for ${email}: ${error.message}`)
    await sleep(2000 * 2 ** attempt)
  }
}
