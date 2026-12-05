import {
  inferImageContentType,
  readStaticPngPixelCount,
  shouldOptimizeThumbnail,
  THUMBNAIL_HEADER_SCAN_BYTES,
  THUMBNAIL_MAX_EDGE,
  THUMBNAIL_QUALITY,
} from './image-processing'

const CLIENT_MAX_INPUT_PIXELS = 16_000_000
const JPEG_MARKER_PREFIX = 0xff
const JPEG_START_OF_IMAGE = 0xffd8
const JPEG_START_OF_SCAN = 0xda
const JPEG_END_OF_IMAGE = 0xd9
const JPEG_FRAME_MARKERS = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf])

function readJpegPixelCount(header: DataView): number | null {
  if (header.byteLength < 2 || header.getUint16(0) !== JPEG_START_OF_IMAGE) return null

  let offset = 2
  while (offset + 3 < header.byteLength) {
    if (header.getUint8(offset++) !== JPEG_MARKER_PREFIX) return null
    while (offset < header.byteLength && header.getUint8(offset) === JPEG_MARKER_PREFIX) offset++
    if (offset + 2 >= header.byteLength) return null

    const marker = header.getUint8(offset++)
    if (marker === JPEG_START_OF_SCAN || marker === JPEG_END_OF_IMAGE) return null
    const length = header.getUint16(offset)
    if (length < 2 || offset + length > header.byteLength) return null
    if (JPEG_FRAME_MARKERS.has(marker)) {
      // The frame segment starts with length and precision, then height and width.
      if (length < 8) return null
      const height = header.getUint16(offset + 3)
      const width = header.getUint16(offset + 5)
      return width * height || null
    }
    offset += length
  }

  return null
}

/**
 * Returns a smaller WebP, or keeps JPEG encoding if WebP is unavailable.
 * Falls back to the original if dimensions are unknown or exceed the browser
 * budget, decoding or encoding fails, or the result is no smaller.
 */
export async function optimizeUploadedThumbnail(file: File, extension: string): Promise<File> {
  if (!shouldOptimizeThumbnail(extension, file.size)) return file

  try {
    const header = new DataView(await file.slice(0, THUMBNAIL_HEADER_SCAN_BYTES).arrayBuffer())
    const sourceType = inferImageContentType(extension)
    const pixels = sourceType === 'image/png'
      ? readStaticPngPixelCount(header)
      : readJpegPixelCount(header)
    if (pixels === null || pixels > CLIENT_MAX_INPUT_PIXELS) return file

    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
    const canvas = document.createElement('canvas')
    try {
      const scale = Math.min(1, THUMBNAIL_MAX_EDGE / Math.max(bitmap.width, bitmap.height))
      canvas.width = Math.max(1, Math.round(bitmap.width * scale))
      canvas.height = Math.max(1, Math.round(bitmap.height * scale))
      const context = canvas.getContext('2d')
      if (!context) return file
      context.imageSmoothingQuality = 'high'
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)

      const encode = (type: string) => new Promise<Blob | null>((resolve) => {
        canvas.toBlob(resolve, type, THUMBNAIL_QUALITY / 100)
      })
      let outputType = 'image/webp'
      let blob = await encode(outputType)
      if (blob?.type !== outputType && sourceType === 'image/jpeg') {
        outputType = 'image/jpeg'
        blob = await encode(outputType)
      }
      if (!blob || blob.type !== outputType || blob.size >= file.size) return file

      const filename = outputType === 'image/webp' ? file.name.slice(0, -extension.length) + '.webp' : file.name
      return new File([blob], filename, { type: blob.type, lastModified: file.lastModified })
    } finally {
      bitmap.close()
      canvas.width = 0
      canvas.height = 0
    }
  } catch {
    return file
  }
}
