'use server'
import { updateTag } from 'next/cache'
import { createServerDb } from '@/lib/supabase/server'
import { requireCapability } from '@/lib/db/session'
import { CLUB_BRANDING_TAG } from '@/lib/club-branding'
import { actionFailure, type ActionResult } from '@/lib/db/action-result'

/** After an admin saves club settings: drop the cached branding so the next render shows the change. */
export async function refreshClubBranding(): Promise<ActionResult> {
  try {
    await requireCapability(await createServerDb(), 'admin')
    updateTag(CLUB_BRANDING_TAG)
    return { ok: true, data: undefined }
  } catch (e) {
    return actionFailure(e)
  }
}
