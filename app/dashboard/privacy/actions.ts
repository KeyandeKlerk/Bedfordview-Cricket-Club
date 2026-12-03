'use server'
import { createServerDb } from '@/lib/supabase/server'
import { eraseOwnAccount } from '@/lib/db/admin/accounts'
import { actionFailure, type ActionResult } from '@/lib/db/action-result'
import { isDbError, WRONG_PASSWORD } from '@/lib/db/errors'
import { DEMO_ACCOUNTS_DISABLED, isDemoDeployment } from '@/lib/deployment'

/** Deletes the caller's own account (POPIA erasure) after re-checking their password; signs them out. */
export async function deleteMyAccountAction(password: string): Promise<ActionResult> {
  if (isDemoDeployment()) return { ok: false, error: DEMO_ACCOUNTS_DISABLED }
  if (typeof password !== 'string' || password.length === 0 || password.length > 200) {
    return { ok: false, error: WRONG_PASSWORD }
  }
  try {
    const db = await createServerDb()
    await eraseOwnAccount(db, password)
    // The account is gone; clear this browser's session cookies.
    await db.auth.signOut({ scope: 'local' }).catch(() => undefined)
    return { ok: true, data: undefined }
  } catch (e) {
    if (isDbError(e, 'FORBIDDEN')) return { ok: false, error: WRONG_PASSWORD }
    return actionFailure(e)
  }
}
