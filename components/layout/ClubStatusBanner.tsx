import { createServerDb } from '@/lib/supabase/server'
import { getSession, hasCapability } from '@/lib/db/session'
import { getEntitlements } from '@/lib/db/club'
import { selectBanner } from '@/lib/club-status'

/**
 * Billing/suspension banner (server component). Signed-in users only:
 * past_due -> admins; suspended -> everyone. Failures to read entitlements never break the page.
 */
export default async function ClubStatusBanner() {
  let banner = null
  try {
    const db = await createServerDb()
    const session = await getSession(db)
    if (!session.userId) return null
    const ent = await getEntitlements(db)
    banner = selectBanner({ signedIn: true, isAdmin: hasCapability(session, 'admin') }, ent)
  } catch {
    return null
  }
  if (!banner) return null
  const suspended = banner.kind === 'suspended'
  return (
    <div
      role="status"
      data-club-status={banner.kind}
      style={{
        position: 'sticky', top: 0, zIndex: 150, textAlign: 'center', fontSize: 13, fontWeight: 600,
        padding: '10px 16px',
        background: suspended ? 'rgba(239,68,68,0.14)' : 'rgba(245,158,11,0.14)',
        borderBottom: `1px solid ${suspended ? 'rgba(239,68,68,0.4)' : 'rgba(245,158,11,0.4)'}`,
        color: suspended ? '#fca5a5' : '#fbbf24',
      }}
    >
      {banner.message}
    </div>
  )
}
