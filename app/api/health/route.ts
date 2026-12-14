import { NextResponse } from 'next/server'
import { createAnonServerDb } from '@/lib/supabase/server'
import { getClubSettings } from '@/lib/db/club'

export const dynamic = 'force-dynamic'

const DB_TIMEOUT_MS = 5000

/**
 * Uptime probe (P3-7): 200 when the app is up and a trivial anonymous read of the club settings succeeds, 503 when
 * the database is unreachable. Returns no secrets, club data or PII; never cached.
 */
export async function GET() {
  const headers = { 'Cache-Control': 'no-store' }
  const started = Date.now()
  try {
    const timeout = new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), DB_TIMEOUT_MS))
    await Promise.race([getClubSettings(createAnonServerDb()), timeout])
    return NextResponse.json({ status: 'ok', db: 'ok', ms: Date.now() - started }, { headers })
  } catch (e) {
    console.error('health check: database unreachable', e instanceof Error ? e.message : e)
    return NextResponse.json({ status: 'degraded', db: 'unreachable', ms: Date.now() - started }, { status: 503, headers })
  }
}
