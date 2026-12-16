import 'server-only'
import { hasOpenOrders } from '@/lib/db/commerce'
import type { Capability, Db } from '@/lib/db/types'
import { moduleOn, type EnabledModules } from '@/lib/modules'
import { getEnabledModules } from '@/lib/modules-server'
import { hasCap, navSectionsFor, type AdminSection } from './sections'

/**
 * With the shop off, whether this person still has orders to finish. Looked up only when that decides something; a
 * failed lookup counts as yes, so open orders are never hidden by an error.
 */
export async function shopOrdersToFinish(db: Db, caps: readonly Capability[], enabled: EnabledModules): Promise<boolean> {
  if (moduleOn(enabled, 'shop') || !hasCap(caps, 'shop')) return false
  return hasOpenOrders(db).catch(() => true)
}

/** The admin nav for this person and this club's modules. */
export async function loadNavSections(db: Db, caps: readonly Capability[]): Promise<AdminSection[]> {
  const enabled = await getEnabledModules()
  return navSectionsFor(caps, enabled, { openOrders: await shopOrdersToFinish(db, caps, enabled) })
}
