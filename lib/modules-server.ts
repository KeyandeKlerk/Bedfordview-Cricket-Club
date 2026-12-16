import 'server-only'
import { cache } from 'react'
import { createServerDb } from '@/lib/supabase/server'
import { listEnabledModules } from '@/lib/db/club'
import type { EnabledModules } from '@/lib/modules'

/**
 * The modules that are on, read once per request (layouts and gates share it) and never cached across requests, so a
 * switch takes effect on the next page load. Null when it cannot be read.
 */
export const getEnabledModules = cache(async (): Promise<EnabledModules> => {
  try {
    return await listEnabledModules(await createServerDb())
  } catch {
    return null
  }
})
