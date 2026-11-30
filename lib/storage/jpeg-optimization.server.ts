import 'server-only'
import sharp from 'sharp'
import { JPEG_MAX_EDGE, JPEG_QUALITY, shouldOptimizeJpeg } from './image-processing'

export async function optimizeImportedJpeg(bytes: ArrayBuffer, extension: string) {
  if (!shouldOptimizeJpeg(extension, bytes.byteLength)) return bytes

  try {
    const image = sharp(bytes, { limitInputPixels: 40_000_000 })
    if ((await image.metadata()).format !== 'jpeg') return bytes

    const optimized = await image
      .autoOrient()
      .resize(JPEG_MAX_EDGE, JPEG_MAX_EDGE, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: JPEG_QUALITY, mozjpeg: true })
      .toBuffer()

    return optimized.byteLength < bytes.byteLength ? optimized : bytes
  } catch {
    // A decoder failure should not prevent an otherwise valid upload.
    return bytes
  }
}
