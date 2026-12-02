// app/analytics/layout.tsx
import { createServerDb } from '@/lib/supabase/server'
import { getAnalyticsStatus } from '@/lib/db/stats'

const MESSAGES = {
  off: 'Analytics are not enabled for this club.',
  unknown: 'No analytics to show yet.',
} as const

export default async function AnalyticsLayout({ children }: { children: React.ReactNode }) {
  const db = await createServerDb()
  const status = await getAnalyticsStatus(db)
  if (status !== 'on') {
    return (
      <div style={{ paddingTop: 'var(--nav-h)', textAlign: 'center', padding: '120px 24px', color: 'var(--muted)' }}>
        {MESSAGES[status]}
      </div>
    )
  }
  return <>{children}</>
}
