import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { createServerDb } from '@/lib/supabase/server'
import { getSession, listMyRoles } from '@/lib/db/session'
import { getClubSettings } from '@/lib/db/club'
import { safeNext } from '@/lib/auth/safe-next'
import { mfaRedirectNeeded, navSectionsFor } from '@/lib/auth/sections'
import ConditionalNotificationBell from '@/components/layout/ConditionalNotificationBell'
import SessionGuard from '@/components/layout/SessionGuard'
import AdminNav from '@/components/admin/AdminNav'

export const dynamic = 'force-dynamic'

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const requested = (await headers()).get('x-pathname')
  const path = requested ?? '/admin'
  const dest = requested ? safeNext(requested, 'http://localhost') : '/admin'
  const db = await createServerDb()
  const session = await getSession(db)
  if (!session.userId) redirect(`/login?next=${encodeURIComponent(dest)}`)

  // The MFA screen is always reachable (its own layout gates it).
  const onMfa = path === '/admin/mfa' || path.startsWith('/admin/mfa/') || path.startsWith('/admin/mfa?')
  if (!onMfa) {
    const [roles, settings, aal] = await Promise.all([
      listMyRoles(db), getClubSettings(db), db.auth.mfa.getAuthenticatorAssuranceLevel(),
    ])
    if (mfaRedirectNeeded({ roles, path, requireMfa: settings.require_admin_mfa, aal: aal.data?.currentLevel ?? null })) {
      redirect(`/admin/mfa?next=${encodeURIComponent(dest)}`)
    }
    if (session.capabilities.length === 0) redirect('/dashboard')
  }

  const sections = navSectionsFor(session.capabilities).map(({ key, label, href }) => ({ key, label, href }))
  return (
    <>
      <SessionGuard />
      {/* Notification bell: keyed on the auth user id (notifications.user_id), not a player id. */}
      <div style={{ position: 'fixed', top: 14, right: 14, zIndex: 200 }}>
        <ConditionalNotificationBell userId={session.userId} />
      </div>
      {onMfa ? children : <AdminNav sections={sections}>{children}</AdminNav>}
    </>
  )
}
