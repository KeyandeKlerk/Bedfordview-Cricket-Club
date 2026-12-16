import type { Db } from '@/lib/db/types'
import { getProofUrl } from '@/lib/db/commerce'
import { toDbError } from '@/lib/db/errors'

/**
 * Opens a proof-of-payment file in a new tab through a short-lived signed URL. The tab is opened inside the click
 * (so popup blockers allow it) and pointed at the URL once it is signed; it is closed again if signing fails.
 */
export async function openProof(db: Db, path: string): Promise<string | null> {
  const tab = window.open('', '_blank')
  if (tab) tab.opener = null
  try {
    const url = await getProofUrl(db, path)
    if (tab) tab.location.href = url
    else window.location.href = url
    return null
  } catch (e) {
    tab?.close()
    return toDbError(e).message
  }
}
