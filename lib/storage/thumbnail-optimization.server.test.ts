import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { optimizeImportedThumbnail } from './thumbnail-optimization.server'

describe('optimizeImportedThumbnail', () => {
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

    const result = await optimizeImportedThumbnail(original, '.jpg')

    expect(result.extension).toBe('.webp')
    expect(result.bytes.byteLength).toBeLessThan(original.byteLength)
    expect(await sharp(result.bytes).metadata()).toMatchObject({ format: 'webp', width: 709, height: 1200 })
  })

  it('preserves transparency when converting a static PNG', async () => {
    const width = 640
    const height = 480
    const pixels = new Uint8Array(width * height * 4)
    let seed = 1
    for (let i = 0; i < pixels.length; i++) {
      seed = Math.imul(seed, 1664525) + 1013904223
      pixels[i] = seed >>> 24
    }
    const png = await sharp(pixels, { raw: { width, height, channels: 4 } }).png().toBuffer()
    const original = Uint8Array.from(png).buffer
    const result = await optimizeImportedThumbnail(original, '.png')

    expect(result.extension).toBe('.webp')
    expect(result.bytes.byteLength).toBeLessThan(original.byteLength)
    expect(await sharp(result.bytes).metadata()).toMatchObject({ format: 'webp', width, height, hasAlpha: true })
  })

  it('preserves other formats, small JPEGs and undecodable input', async () => {
    const oversized = new ArrayBuffer(300_001)
    const small = new ArrayBuffer(300_000)

    expect(await optimizeImportedThumbnail(oversized, '.gif')).toEqual({ bytes: oversized, extension: '.gif' })
    expect(await optimizeImportedThumbnail(small, '.jpeg')).toEqual({ bytes: small, extension: '.jpeg' })
    expect(await optimizeImportedThumbnail(oversized, '.jpeg')).toEqual({ bytes: oversized, extension: '.jpeg' })
  })
})
