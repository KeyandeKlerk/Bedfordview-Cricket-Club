import { describe, expect, it } from 'vitest'
import { altFromFileName, fitWithin, GALLERY_MAX_INPUT_BYTES, validateGalleryFile } from '../image'
import { galleryImageUrl, galleryObjectPath } from '@/lib/db/gallery'

describe('gallery image helpers', () => {
  it('fits the longer side within the maximum and never enlarges', () => {
    expect(fitWithin(4000, 3000, 2000)).toEqual({ width: 2000, height: 1500 })
    expect(fitWithin(3000, 4000, 2000)).toEqual({ width: 1500, height: 2000 })
    expect(fitWithin(800, 600, 2000)).toEqual({ width: 800, height: 600 })
    expect(fitWithin(10000, 1, 480)).toEqual({ width: 480, height: 1 })
  })
  it('accepts JPEG, PNG and WebP up to 25 MB and refuses the rest', () => {
    expect(validateGalleryFile({ type: 'image/jpeg', size: 1000 })).toBeNull()
    expect(validateGalleryFile({ type: 'image/webp', size: 1000 })).toBeNull()
    expect(validateGalleryFile({ type: 'image/gif', size: 1000 })).toMatch(/JPEG, PNG or WebP/)
    expect(validateGalleryFile({ type: 'image/svg+xml', size: 1000 })).not.toBeNull()
    expect(validateGalleryFile({ type: 'image/png', size: GALLERY_MAX_INPUT_BYTES + 1 })).toMatch(/25 MB/)
    expect(validateGalleryFile({ type: 'image/png', size: 0 })).not.toBeNull()
  })
  it('derives a readable default description from a file name', () => {
    expect(altFromFileName('IMG_2041.jpg')).toBe('IMG 2041')
    expect(altFromFileName('first-over.PNG')).toBe('first over')
  })
  it('keeps storage paths and app URLs in step (the storage policy keys off the path shape)', () => {
    const a = '11111111-1111-4111-8111-111111111111'
    const p = '22222222-2222-4222-8222-222222222222'
    expect(galleryObjectPath(a, p, 'full')).toBe(`${a}/${p}.jpg`)
    expect(galleryObjectPath(a, p, 'thumb')).toBe(`${a}/${p}-thumb.jpg`)
    expect(galleryImageUrl(a, p, 'thumb')).toBe(`/gallery/img/${a}/${p}-thumb.jpg`)
  })
})
