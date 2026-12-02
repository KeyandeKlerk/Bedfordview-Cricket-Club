// app/analytics/layout.tsx
import { createServerDb } from '@/lib/supabase/server'
import { isAnalyticsAvailable } from '@/lib/db/stats'

export default async function AnalyticsLayout({ children }: { children: React.ReactNode }) {
  const db = await createServerDb()
  if (!(await isAnalyticsAvailable(db))) {
    return (
      <div style={{ paddingTop: 'var(--nav-h)', textAlign: 'center', padding: '120px 24px', color: 'var(--muted)' }}>
        Analytics are not available right now.
      </div>
    )
  }
  return <>{children}</>
}
