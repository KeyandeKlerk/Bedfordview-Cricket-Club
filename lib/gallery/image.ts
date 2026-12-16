// Client-side preparation of gallery uploads: validate, decode, resize and re-encode as JPEG (a full size and a
// thumbnail). Re-encoding through a canvas also drops EXIF metadata such as GPS location.

export const GALLERY_FULL_MAX = 2000
export const GALLERY_THUMB_MAX = 480
/** What a person may pick (before resizing); the stored files are far smaller. */
export const GALLERY_MAX_INPUT_BYTES = 25 * 1024 * 1024
/** The bucket's own limit for each stored file. */
export const GALLERY_MAX_STORED_BYTES = 4 * 1024 * 1024
export const GALLERY_INPUT_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const
export const GALLERY_ACCEPT = GALLERY_INPUT_TYPES.join(',')

/** Scales (w, h) down so the longer side is at most `max`; never enlarges. */
export function fitWithin(w: number, h: number, max: number): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(w, h))
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) }
}

/** A user-facing reason the file cannot be used, or null. */
export function validateGalleryFile(file: { type: string; size: number; name?: string }): string | null {
  if (!(GALLERY_INPUT_TYPES as readonly string[]).includes(file.type)) return 'Only JPEG, PNG or WebP photos can be uploaded.'
  if (file.size > GALLERY_MAX_INPUT_BYTES) return 'That photo is larger than 25 MB.'
  if (file.size === 0) return 'That file is empty.'
  return null
}

/** A readable default description from a file name ("IMG_2041.jpg" -> "IMG 2041"). */
export function altFromFileName(name: string): string {
  return name.replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ').trim()
}

export type PreparedImage = { full: Blob; thumb: Blob; width: number; height: number }

function toJpeg(source: ImageBitmap, width: number, height: number, quality: number): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return Promise.reject(new Error('Canvas is not available.'))
  ctx.fillStyle = '#fff' // PNG / WebP transparency becomes white instead of black
  ctx.fillRect(0, 0, width, height)
  ctx.drawImage(source, 0, 0, width, height)
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not encode the photo.'))), 'image/jpeg', quality))
}

export async function prepareGalleryImage(file: File): Promise<PreparedImage> {
  const invalid = validateGalleryFile(file)
  if (invalid) throw new Error(invalid)
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file) // applies the EXIF orientation
  } catch {
    throw new Error('This browser could not read that photo.')
  }
  try {
    const fullSize = fitWithin(bitmap.width, bitmap.height, GALLERY_FULL_MAX)
    const thumbSize = fitWithin(bitmap.width, bitmap.height, GALLERY_THUMB_MAX)
    let full = await toJpeg(bitmap, fullSize.width, fullSize.height, 0.85)
    for (const q of [0.75, 0.65, 0.5]) {
      if (full.size <= GALLERY_MAX_STORED_BYTES) break
      full = await toJpeg(bitmap, fullSize.width, fullSize.height, q)
    }
    if (full.size > GALLERY_MAX_STORED_BYTES) throw new Error('That photo is too detailed to compress below 4 MB.')
    const thumb = await toJpeg(bitmap, thumbSize.width, thumbSize.height, 0.8)
    return { full, thumb, width: fullSize.width, height: fullSize.height }
  } finally {
    bitmap.close()
  }
}
