import 'server-only'
import { headers } from 'next/headers'
import { notFound, redirect } from 'next/navigation'
import { createServerDb } from '@/lib/supabase/server'
import { getSession, hasCapability, listMyRoles } from '@/lib/db/session'
import { getClubSettings } from '@/lib/db/club'
import { mfaRedirectNeeded, ADMIN_SECTIONS } from './sections'
import { safeNext } from './safe-next'
import type { Capability } from '@/lib/db/types'

/**
 * Server-side section guard for per-section layouts: signed in, MFA satisfied when required,
 * and any one of the section's capabilities (admin implies all). Otherwise 404.
 */
export async function guardSection(key: string, extra: Capability[] = []): Promise<void> {
  const sec = ADMIN_SECTIONS.find((x) => x.key === key)
  if (!sec) notFound()
  // The real requested path (set by proxy.ts); only the redirect destination depends on it.
  const requested = (await headers()).get('x-pathname')
  const path = requested ? safeNext(requested, 'http://localhost') : sec.href
  const db = await createServerDb()
  const session = await getSession(db)
  if (!session.userId) redirect(`/login?next=${encodeURIComponent(path)}`)
  const allowed = [sec.capability, ...extra].some((c) => hasCapability(session, c))
  if (!allowed) {
    // A raw admin/shop role stripped by aal1 should be sent to MFA rather than a 404.
    const [roles, settings, aal] = await Promise.all([
      listMyRoles(db), getClubSettings(db), db.auth.mfa.getAuthenticatorAssuranceLevel(),
    ])
    if (mfaRedirectNeeded({ roles, path: sec.href, requireMfa: settings.require_admin_mfa, aal: aal.data?.currentLevel ?? null })) {
      redirect(`/admin/mfa?next=${encodeURIComponent(path)}`)
    }
    notFound()
  }
}
