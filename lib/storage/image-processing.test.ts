import { describe, expect, it } from 'vitest'
import { inferImageContentType, readStaticPngPixelCount } from './image-processing'

describe('inferImageContentType', () => {
  it('maps every accepted image extension to its MIME type, case-insensitively', () => {
    expect(inferImageContentType('.jpg')).toBe('image/jpeg')
    expect(inferImageContentType('.jpeg')).toBe('image/jpeg')
    expect(inferImageContentType('.png')).toBe('image/png')
    expect(inferImageContentType('.webp')).toBe('image/webp')
    expect(inferImageContentType('.gif')).toBe('image/gif')
    expect(inferImageContentType('.GIF')).toBe('image/gif')
  })

  it('returns undefined for an unknown extension', () => {
    expect(inferImageContentType('.bmp')).toBeUndefined()
  })
})

it('only reads dimensions from a PNG confirmed to be static before its first image data', () => {
  const header = new DataView(new ArrayBuffer(41))
  header.setUint32(0, 0x89504e47)
  header.setUint32(4, 0x0d0a1a0a)
  header.setUint32(8, 13)
  header.setUint32(12, 0x49484452) // IHDR
  header.setUint32(16, 2000)
  header.setUint32(20, 1000)
  header.setUint32(37, 0x49444154) // IDAT
  expect(readStaticPngPixelCount(header)).toBe(2_000_000)
  header.setUint32(37, 0x6163544c) // acTL
  expect(readStaticPngPixelCount(header)).toBeNull()
  expect(readStaticPngPixelCount(new DataView(header.buffer, 0, 33))).toBeNull()
})
