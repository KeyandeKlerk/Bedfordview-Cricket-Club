'use server'
import { createServerDb } from '@/lib/supabase/server'
import { deleteAccount, inviteUser, listAccounts, type Account } from '@/lib/db/admin/accounts'
import { actionFailure, type ActionResult } from '@/lib/db/action-result'
import { DEMO_ACCOUNTS_DISABLED, isDemoDeployment } from '@/lib/deployment'

// Each action re-checks admin inside lib/db/admin/accounts with the caller's own session.

export async function listAccountsAction(): Promise<ActionResult<Account[]>> {
  try {
    return { ok: true, data: await listAccounts(await createServerDb()) }
  } catch (e) {
    return actionFailure(e)
  }
}

export async function inviteUserAction(email: string): Promise<ActionResult> {
  if (isDemoDeployment()) return { ok: false, error: DEMO_ACCOUNTS_DISABLED }
  try {
    await inviteUser(await createServerDb(), String(email ?? ''))
    return { ok: true, data: undefined }
  } catch (e) {
    // The invite's INVALID_INPUT detail ("enter a valid email", "already registered") is what the admin needs to see.
    return actionFailure(e, console.error, { exposeDetail: true })
  }
}

export async function deleteAccountAction(userId: string): Promise<ActionResult> {
  if (isDemoDeployment()) return { ok: false, error: DEMO_ACCOUNTS_DISABLED }
  try {
    await deleteAccount(await createServerDb(), String(userId ?? ''))
    return { ok: true, data: undefined }
  } catch (e) {
    return actionFailure(e)
  }
}
