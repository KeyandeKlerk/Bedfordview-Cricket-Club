import 'server-only'
import { hasOrders } from '@/lib/db/commerce'
import type { Capability, Db } from '@/lib/db/types'
import { moduleOn, SELLING, type EnabledModules } from '@/lib/modules'
import { getEnabledModules } from '@/lib/modules-server'
import { getWords } from '@/lib/wording-server'
import { hasCap, navSectionsFor, type AdminSection } from './sections'

/**
 * With the shop and memberships off, whether this person has orders to manage (finish, refund or look up). Looked up only when that decides something; a
 * failed lookup counts as yes, so orders are never hidden by an error.
 */
export async function shopOrdersToManage(db: Db, caps: readonly Capability[], enabled: EnabledModules): Promise<boolean> {
  if (moduleOn(enabled, SELLING) || !hasCap(caps, 'shop')) return false
  return hasOrders(db).catch(() => true)
}

/** The admin nav for this person and this club's modules. */
export async function loadNavSections(db: Db, caps: readonly Capability[]): Promise<AdminSection[]> {
  const enabled = await getEnabledModules()
  const w = await getWords()
  return navSectionsFor(caps, enabled, { hasOrders: await shopOrdersToManage(db, caps, enabled) })
    .map((s) => (s.key === 'players' ? { ...s, label: w.People } : s.key === 'settings' ? { ...s, label: `${w.Org} settings` } : s))
}
