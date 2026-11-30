import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { optimizeImportedJpeg } from './jpeg-optimization.server'

describe('optimizeImportedJpeg', () => {
  it('compresses and applies the orientation of a large JPEG', async () => {
    const width = 2200
    const height = 1300
    const pixels = new Uint8Array(width * height * 3)
    let seed = 1
    for (let i = 0; i < pixels.length; i++) {
      seed = Math.imul(seed, 1664525) + 1013904223
      pixels[i] = seed >>> 24
    }
    const jpeg = await sharp(pixels, { raw: { width, height, channels: 3 } })
      .jpeg({ quality: 100 })
      .withMetadata({ orientation: 6 })
      .toBuffer()
    const original = Uint8Array.from(jpeg).buffer

    const result = await optimizeImportedJpeg(original, '.jpg')

    expect(result.byteLength).toBeLessThan(original.byteLength)
    expect(await sharp(result).metadata()).toMatchObject({ format: 'jpeg', width: 945, height: 1600 })
  })

  it('preserves other formats, small JPEGs and undecodable input', async () => {
    const oversized = new ArrayBuffer(300_001)
    const small = new ArrayBuffer(300_000)

    expect(await optimizeImportedJpeg(oversized, '.gif')).toBe(oversized)
    expect(await optimizeImportedJpeg(small, '.jpeg')).toBe(small)
    expect(await optimizeImportedJpeg(oversized, '.jpeg')).toBe(oversized)
  })
})
