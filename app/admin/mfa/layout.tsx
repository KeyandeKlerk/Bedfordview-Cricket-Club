import { notFound, redirect } from 'next/navigation'
import { createServerDb } from '@/lib/supabase/server'
import { listMyRoles } from '@/lib/db/session'
import { canUseMfaScreen } from '@/lib/auth/mfa'

export const dynamic = 'force-dynamic'

/** Server gate: only users holding a raw admin or shop role row may reach the TOTP screen. */
export default async function MfaLayout({ children }: { children: React.ReactNode }) {
  const db = await createServerDb()
  const { data: { user } } = await db.auth.getUser()
  if (!user) redirect('/login?next=/admin/mfa')
  const roles = await listMyRoles(db)
  if (!canUseMfaScreen(roles)) notFound()
  return <>{children}</>
}
