import { uploadImage } from '@/lib/db/content'
import type { Db } from '@/lib/db/types'

/**
 * @deprecated Upload helpers moved to `uploadImage` in lib/db/content.ts. This shim keeps the
 * not-yet-migrated news editor compiling until Task 15 removes it.
 */
export async function uploadNewsImage(
  db: Db,
  blob: Blob,
  _userId: string,
  extension: string = 'jpg'
): Promise<{ url: string | null; error: string | null }> {
  void extension
  try {
    return { url: await uploadImage(db, 'news-images', blob), error: null }
  } catch (e) {
    return { url: null, error: e instanceof Error ? e.message : 'Upload failed' }
  }
}
