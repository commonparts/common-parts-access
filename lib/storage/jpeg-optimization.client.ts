import { JPEG_MAX_EDGE, JPEG_QUALITY, shouldOptimizeJpeg } from './image-processing'

export async function optimizeUploadedJpeg(file: File, extension: string): Promise<File> {
  if (!shouldOptimizeJpeg(extension, file.size)) return file

  try {
    const signature = new Uint8Array(await file.slice(0, 3).arrayBuffer())
    if (signature[0] !== 0xff || signature[1] !== 0xd8 || signature[2] !== 0xff) return file

    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
    const canvas = document.createElement('canvas')
    try {
      const scale = Math.min(1, JPEG_MAX_EDGE / Math.max(bitmap.width, bitmap.height))
      canvas.width = Math.max(1, Math.round(bitmap.width * scale))
      canvas.height = Math.max(1, Math.round(bitmap.height * scale))
      const context = canvas.getContext('2d')
      if (!context) return file
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)

      const blob = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY / 100)
      })
      if (!blob || blob.type !== 'image/jpeg' || blob.size >= file.size) return file

      return new File([blob], file.name, { type: blob.type, lastModified: file.lastModified })
    } finally {
      bitmap.close()
      canvas.width = 0
      canvas.height = 0
    }
  } catch {
    return file
  }
}
