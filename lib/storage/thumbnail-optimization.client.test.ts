import { afterEach, describe, expect, it, vi } from 'vitest'
import { optimizeUploadedThumbnail } from './thumbnail-optimization.client'

afterEach(() => vi.unstubAllGlobals())

function jpegFile(width: number, height: number): File {
  const bytes = new Uint8Array(300_001)
  bytes.set([
    0xff, 0xd8, // Start of image
    0xff, 0xe1, 0x00, 0x04, 0x00, 0x00, // APP1 segment before the frame
    0xff, 0xc2, 0x00, 0x0b, 0x08, // Progressive frame, 8-bit precision
    height >> 8, height & 0xff, width >> 8, width & 0xff,
    0x01, 0x01, 0x11, 0x00, // One component
  ])
  return new File([bytes], 'photo.jpg', { lastModified: 42 })
}

describe('optimizeUploadedThumbnail', () => {
  it('returns the smaller WebP with a matching extension', async () => {
    const original = jpegFile(2800, 1400)
    const blob = new Blob(['encoded'], { type: 'image/webp' })
    const close = vi.fn()
    const drawImage = vi.fn()
    const bitmap = { width: 2800, height: 1400, close }
    const decode = vi.fn().mockResolvedValue(bitmap)
    const encode = vi.fn((callback: (result: Blob) => void) => callback(blob))
    vi.stubGlobal('createImageBitmap', decode)
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ drawImage }), toBlob: encode }) })

    const result = await optimizeUploadedThumbnail(original, '.jpg')

    expect(decode).toHaveBeenCalledWith(original, { imageOrientation: 'from-image' })
    expect(drawImage).toHaveBeenCalledWith(bitmap, 0, 0, 1200, 600)
    expect(encode).toHaveBeenCalledWith(expect.any(Function), 'image/webp', 0.85)
    expect(close).toHaveBeenCalledOnce()
    expect(result).toMatchObject({ name: 'photo.webp', type: blob.type, size: blob.size, lastModified: 42 })
  })

  it('skips the decoder for a compressed 48-megapixel JPEG', async () => {
    const original = jpegFile(8000, 6000)
    const decode = vi.fn()
    vi.stubGlobal('createImageBitmap', decode)

    expect(await optimizeUploadedThumbnail(original, '.jpg')).toBe(original)
    expect(decode).not.toHaveBeenCalled()
  })

  it('keeps a mislabeled image before decoding it', async () => {
    const original = new File([new Uint8Array(300_001)], 'photo.jpg')
    const decode = vi.fn()
    vi.stubGlobal('createImageBitmap', decode)

    expect(await optimizeUploadedThumbnail(original, '.jpg')).toBe(original)
    expect(decode).not.toHaveBeenCalled()
  })

  it('falls back to a smaller JPEG when the browser cannot encode WebP', async () => {
    const original = jpegFile(2800, 1400)
    const encode = vi.fn((callback: (result: Blob) => void, type: string) => {
      callback(new Blob(['encoded'], { type: type === 'image/webp' ? 'image/png' : type }))
    })
    vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue({ width: 2800, height: 1400, close: vi.fn() }))
    vi.stubGlobal('document', {
      createElement: () => ({
        getContext: () => ({ drawImage: vi.fn() }),
        toBlob: encode,
      }),
    })

    const result = await optimizeUploadedThumbnail(original, '.jpg')
    expect(encode.mock.calls.map(([, type]) => type)).toEqual(['image/webp', 'image/jpeg'])
    expect(result).toMatchObject({ name: original.name, type: 'image/jpeg' })
    expect(result.size).toBeLessThan(original.size)
  })
})
