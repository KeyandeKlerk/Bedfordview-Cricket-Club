import 'server-only'
import { getClubBranding } from '@/lib/club-branding'
import { wordsFor, type Words } from '@/lib/wording'

/** The words for this client, from the cached branding (refreshed when an admin saves the settings). */
export async function getWords(): Promise<Words> {
  return wordsFor((await getClubBranding())?.client_type)
}
