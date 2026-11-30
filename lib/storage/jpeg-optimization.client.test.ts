import { afterEach, describe, expect, it, vi } from 'vitest'
import { optimizeUploadedJpeg } from './jpeg-optimization.client'

afterEach(() => vi.unstubAllGlobals())

describe('optimizeUploadedJpeg', () => {
  it('uploads the smaller encoding under the same filename', async () => {
    const pixels = new Uint8Array(300_001)
    pixels.set([0xff, 0xd8, 0xff])
    const original = new File([pixels], 'photo.jpg', { lastModified: 42 })
    const blob = new Blob(['encoded'], { type: 'image/jpeg' })
    const close = vi.fn()
    const drawImage = vi.fn()
    const bitmap = { width: 2800, height: 1400, close }
    const decode = vi.fn().mockResolvedValue(bitmap)
    const encode = vi.fn((callback: (result: Blob) => void) => callback(blob))
    vi.stubGlobal('createImageBitmap', decode)
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ drawImage }), toBlob: encode }) })

    const result = await optimizeUploadedJpeg(original, '.jpg')

    expect(decode).toHaveBeenCalledWith(original, { imageOrientation: 'from-image' })
    expect(drawImage).toHaveBeenCalledWith(bitmap, 0, 0, 1600, 800)
    expect(encode).toHaveBeenCalledWith(expect.any(Function), 'image/jpeg', 0.82)
    expect(close).toHaveBeenCalledOnce()
    expect(result).toMatchObject({ name: original.name, type: blob.type, size: blob.size, lastModified: 42 })
  })

  it('keeps a mislabeled image before decoding it', async () => {
    const original = new File([new Uint8Array(300_001)], 'photo.jpg')
    const decode = vi.fn()
    vi.stubGlobal('createImageBitmap', decode)

    expect(await optimizeUploadedJpeg(original, '.jpg')).toBe(original)
    expect(decode).not.toHaveBeenCalled()
  })
})
