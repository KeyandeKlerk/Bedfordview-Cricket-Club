'use client'
import { useClubStatus, useSession } from './SessionProvider'
import { hasCapability } from '@/lib/db/session'
import { selectBanner } from '@/lib/club-status'

/**
 * Billing/suspension banner, mounted once in the root layout. Signed-in users only:
 * past_due -> admins; suspended -> everyone.
 */
export default function ClubStatusBanner() {
  const session = useSession()
  const status = useClubStatus()
  const banner = selectBanner(
    { signedIn: !!session.userId, isAdmin: hasCapability(session, 'admin') },
    status.state === 'ok' ? null : { billing_status: status.state, grace_ends_at: status.graceEndsAt },
  )
  if (!banner) return null
  const suspended = banner.kind === 'suspended'
  return (
    <div
      role="status"
      data-club-status={banner.kind}
      style={{
        position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 150, textAlign: 'center', fontSize: 13, fontWeight: 600,
        padding: '10px 16px',
        background: suspended ? 'rgba(239,68,68,0.14)' : 'rgba(245,158,11,0.14)',
        borderTop: `1px solid ${suspended ? 'rgba(239,68,68,0.4)' : 'rgba(245,158,11,0.4)'}`,
        color: suspended ? '#fca5a5' : '#fbbf24',
      }}
    >
      {banner.message}
    </div>
  )
}
