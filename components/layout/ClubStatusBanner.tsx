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
        background: suspended ? 'rgb(var(--c-red) / 0.14)' : 'rgb(var(--c-gold) / 0.14)',
        borderTop: `1px solid ${suspended ? 'rgb(var(--c-red) / 0.4)' : 'rgb(var(--c-gold) / 0.4)'}`,
        color: suspended ? 'rgb(var(--c-red-soft))' : 'rgb(var(--c-amber))',
      }}
    >
      {banner.message}
    </div>
  )
}
