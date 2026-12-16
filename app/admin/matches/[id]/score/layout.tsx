import ModuleGate from '@/components/ModuleGate'
import { guardSection } from '@/lib/auth/guard'
import { getMatch } from '@/lib/db/cricket'
import { moduleOn } from '@/lib/modules'
import { getEnabledModules } from '@/lib/modules-server'
import { createServerDb } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'

/** A match already under way can be scored to its end after scoring is switched off. */
export default async function Layout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  await guardSection('scoring')
  if (moduleOn(await getEnabledModules(), 'scoring')) return <>{children}</>
  const match = await getMatch(await createServerDb(), (await params).id).catch(() => null)
  if (match && (match.status === 'in_progress' || match.status === 'innings_break')) return <>{children}</>
  return <ModuleGate module="scoring">{children}</ModuleGate>
}
