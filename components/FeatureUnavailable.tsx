'use client'
import type { Feature } from '@/lib/db/club'
import { FEATURE_LABELS, FEATURE_NEUTRAL, operatorContactEmail, upgradeMailto } from '@/lib/features'
import { useClub, useSession } from '@/components/layout/SessionProvider'

/**
 * A plan feature is off (P3-4). Staff learn it is a plan matter (admins also get the operator contact); members and
 * visitors get a neutral line with no plan or upgrade language.
 */
export default function FeatureUnavailable({ feature, variant = 'inline' }: { feature: Feature; variant?: 'page' | 'inline' }) {
  const { capabilities } = useSession()
  const club = useClub()
  const isAdmin = capabilities.includes('admin')
  const isStaff = capabilities.length > 0
  const email = operatorContactEmail()
  const mailto = upgradeMailto(feature, club.name, email)

  const body = isStaff ? (
    <>
      <strong style={{ color: 'var(--text)' }}>{FEATURE_LABELS[feature]}</strong> isn’t on your club’s plan.{' '}
      {!isAdmin
        ? <>Ask a club admin to add it.</>
        : mailto
          ? <>To add it, contact <a href={mailto} style={{ color: 'var(--sky)' }}>{email}</a>.</>
          : <>Contact your provider to add it.</>}
    </>
  ) : FEATURE_NEUTRAL[feature]

  if (variant === 'page') {
    return (
      <div data-testid={`feature-off-${feature}`} style={{ paddingTop: 'var(--nav-h)', minHeight: '60vh' }}>
        <div className="container" style={{ textAlign: 'center', padding: '96px 16px', color: 'var(--muted)', fontSize: 15, lineHeight: 1.6 }}>
          {body}
        </div>
      </div>
    )
  }
  return (
    <div data-testid={`feature-off-${feature}`} role="note"
      style={{ border: '1px solid var(--border)', borderRadius: 8, padding: '10px 14px', fontSize: 13, color: 'var(--muted)', lineHeight: 1.5 }}>
      {body}
    </div>
  )
}
