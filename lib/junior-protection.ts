import type { Capability } from '@/lib/db/types'

/**
 * Whether this viewer may see lists of players by junior team or league, which show children's ages. Off ('full') shows
 * them to everyone; coaches and admins always see them. The views apply the same rule (`private.hide_junior_lists`).
 */
export function juniorListsShown(juniorDisplay: string | undefined, capabilities: readonly Capability[]): boolean {
  return juniorDisplay === 'full' || capabilities.includes('coach') || capabilities.includes('admin')
}
