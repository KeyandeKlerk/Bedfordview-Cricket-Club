// app/analytics/layout.tsx
import { createServerDb } from '@/lib/supabase/server'
import { getAnalyticsStatus } from '@/lib/db/stats'
import ModuleGate from '@/components/ModuleGate'
import { moduleOn } from '@/lib/modules'
import { getEnabledModules } from '@/lib/modules-server'


export default async function AnalyticsLayout({ children }: { children: React.ReactNode }) {
  if (!moduleOn(await getEnabledModules(), 'analytics')) return <ModuleGate module="analytics">{children}</ModuleGate>
  const status = await getAnalyticsStatus(await createServerDb())
  if (status !== 'on') {
    return (
      <div style={{ paddingTop: 'var(--nav-h)', textAlign: 'center', padding: '120px 24px', color: 'var(--muted)' }}>
        No analytics to show yet.
      </div>
    )
  }
  return <>{children}</>
}
