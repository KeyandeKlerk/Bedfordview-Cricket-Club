import { NextResponse, type NextRequest } from 'next/server'
import type { EmailOtpType } from '@supabase/supabase-js'
import { createServerDb } from '@/lib/supabase/server'
import { safeNext } from '@/lib/auth/safe-next'

/**
 * Landing route for Supabase email links (sign-up confirmation, password recovery).
 * Handles both the PKCE `code` flow and the `token_hash` + `type` flow.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get('code')
  const tokenHash = searchParams.get('token_hash')
  const type = searchParams.get('type') as EmailOtpType | null
  const target = safeNext(searchParams.get('next'), origin)

  const db = await createServerDb()
  let ok = false
  if (code) {
    ok = !(await db.auth.exchangeCodeForSession(code)).error
  } else if (tokenHash && type) {
    ok = !(await db.auth.verifyOtp({ type, token_hash: tokenHash })).error
  }

  if (ok) return NextResponse.redirect(new URL(target, origin))
  const fail = new URL('/login', origin)
  fail.searchParams.set('error', 'confirm_failed')
  return NextResponse.redirect(fail)
}
