// app/analytics/layout.tsx
import { createServerDb } from '@/lib/supabase/server'
import { getAnalyticsStatus } from '@/lib/db/stats'
import FeatureUnavailable from '@/components/FeatureUnavailable'


export default async function AnalyticsLayout({ children }: { children: React.ReactNode }) {
  const db = await createServerDb()
  const status = await getAnalyticsStatus(db)
  if (status === 'off') return <FeatureUnavailable feature="analytics" variant="page" />
  if (status !== 'on') {
    return (
      <div style={{ paddingTop: 'var(--nav-h)', textAlign: 'center', padding: '120px 24px', color: 'var(--muted)' }}>
        No analytics to show yet.
      </div>
    )
  }
  return <>{children}</>
}
