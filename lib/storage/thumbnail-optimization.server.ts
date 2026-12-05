import 'server-only'
import sharp from 'sharp'
import {
  inferImageContentType,
  readStaticPngPixelCount,
  shouldOptimizeThumbnail,
  THUMBNAIL_HEADER_SCAN_BYTES,
  THUMBNAIL_MAX_EDGE,
  THUMBNAIL_QUALITY,
} from './image-processing'

const SERVER_MAX_INPUT_PIXELS = 40_000_000

export async function optimizeImportedThumbnail(
  bytes: ArrayBuffer,
  extension: string,
): Promise<{ bytes: ArrayBuffer | Buffer; extension: string }> {
  const original = { bytes, extension }
  if (!shouldOptimizeThumbnail(extension, bytes.byteLength)) return original

  try {
    const format = inferImageContentType(extension) === 'image/png' ? 'png' : 'jpeg'
    if (format === 'png') {
      const header = new DataView(bytes, 0, Math.min(bytes.byteLength, THUMBNAIL_HEADER_SCAN_BYTES))
      if (readStaticPngPixelCount(header) === null) return original
    }
    const image = sharp(bytes, { limitInputPixels: SERVER_MAX_INPUT_PIXELS })
    if ((await image.metadata()).format !== format) return original

    const optimized = await image
      .autoOrient()
      .resize(THUMBNAIL_MAX_EDGE, THUMBNAIL_MAX_EDGE, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: THUMBNAIL_QUALITY })
      .toBuffer()

    return optimized.byteLength < bytes.byteLength ? { bytes: optimized, extension: '.webp' } : original
  } catch {
    // A decoder failure should not prevent an otherwise valid upload.
    return original
  }
}
