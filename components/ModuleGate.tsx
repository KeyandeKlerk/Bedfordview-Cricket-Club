import { notFound } from 'next/navigation'
import FeatureUnavailable from '@/components/FeatureUnavailable'
import { createServerDb } from '@/lib/supabase/server'
import { getSession } from '@/lib/db/session'
import { moduleOn, type ModuleKey } from '@/lib/modules'
import { getEnabledModules } from '@/lib/modules-server'

/**
 * Server gate for a page that belongs to a module (a list = open while any one is on). Off: staff are told it is a plan matter, everyone else gets "not
 * found". Never put it around order pages (/shop/order, /membership/order, /order, /admin/orders): orders already
 * placed must stay reachable. In admin layouts call guardSection first.
 */
export default async function ModuleGate({ module, children }: { module: ModuleKey | readonly ModuleKey[]; children: React.ReactNode }) {
  if (moduleOn(await getEnabledModules(), module)) return <>{children}</>
  const { capabilities } = await getSession(await createServerDb())
  if (capabilities.length === 0) notFound()
  return <FeatureUnavailable feature={typeof module === 'string' ? module : module[0]} variant="page" />
}
