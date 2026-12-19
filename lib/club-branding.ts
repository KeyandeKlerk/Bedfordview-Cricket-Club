import 'server-only'
import { unstable_cache } from 'next/cache'
import { createAnonServerDb } from '@/lib/supabase/server'
import { getClubSettings, type ClubSettingsPublic } from '@/lib/db/club'

/**
 * Club branding for the root layout, cached across requests (P2-18). Every page renders per request (the root
 * layout reads the session and the CSP nonce), so this removes the per-request club_settings read instead.
 * Saving settings calls `updateTag(CLUB_BRANDING_TAG)` (app/admin/settings/actions.ts); the 5-minute
 * revalidate covers writes made outside the app (SQL, provisioning).
 */
export const CLUB_BRANDING_TAG = 'club-branding'

export type ClubBranding = Pick<ClubSettingsPublic, 'name' | 'short_name' | 'primary_colour' | 'logo_url' | 'favicon_url' | 'timezone' | 'client_type'>

const cached = unstable_cache(
  async (): Promise<ClubBranding> => {
    const s = await getClubSettings(createAnonServerDb())
    return { name: s.name, short_name: s.short_name, primary_colour: s.primary_colour, logo_url: s.logo_url, favicon_url: s.favicon_url, timezone: s.timezone, client_type: s.client_type }
  },
  ['club-branding-v2'],
  { tags: [CLUB_BRANDING_TAG], revalidate: 300 },
)

/** Null when settings cannot be read (fresh install, database down): callers fall back to defaults. Errors are not cached. */
export async function getClubBranding(): Promise<ClubBranding | null> {
  try {
    return await cached()
  } catch {
    return null
  }
}
