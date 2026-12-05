const INVALID_CHARS_REGEX = /[^A-Za-z0-9._-]/g

export const THUMBNAIL_MAX_EDGE = 1200
export const THUMBNAIL_QUALITY = 85
export const THUMBNAIL_HEADER_SCAN_BYTES = 256 * 1024
const THUMBNAIL_OPTIMIZATION_THRESHOLD_BYTES = 300_000

export function shouldOptimizeThumbnail(extension: string, size: number): boolean {
	const type = inferImageContentType(extension)
	return size > THUMBNAIL_OPTIMIZATION_THRESHOLD_BYTES && (type === 'image/jpeg' || type === 'image/png')
}

/** Checks the PNG header through the first image-data chunk, before decoding. */
export function readStaticPngPixelCount(header: DataView): number | null {
	const signatureStart = 0x89504e47
	const signatureEnd = 0x0d0a1a0a
	const imageHeader = 0x49484452 // IHDR
	const animationControl = 0x6163544c // acTL
	const imageData = 0x49444154 // IDAT
	if (header.byteLength < 33 || header.getUint32(0) !== signatureStart || header.getUint32(4) !== signatureEnd ||
		header.getUint32(8) !== 13 || header.getUint32(12) !== imageHeader) return null

	// APNG must declare its animation before the first IDAT chunk.
	for (let offset = 33; offset + 8 <= header.byteLength;) {
		const length = header.getUint32(offset)
		const type = header.getUint32(offset + 4)
		if (type === animationControl) return null
		if (type === imageData) return header.getUint32(16) * header.getUint32(20) || null
		offset += 12 + length
	}
	return null
}

export function sanitizeFilename(name: string, fallback: string): string {
	const trimmed = name.trim().replace(/\s+/g, '-')
	const cleaned = trimmed.replace(INVALID_CHARS_REGEX, '').replace(/-+/g, '-').replace(/_+/g, '_')
	const safe = cleaned || fallback
	return safe.slice(0, 120)
}

const IMAGE_CONTENT_TYPES: Record<string, string> = {
	'.jpg': 'image/jpeg',
	'.jpeg': 'image/jpeg',
	'.png': 'image/png',
	'.webp': 'image/webp',
	'.gif': 'image/gif',
}

export function inferImageContentType(extension: string): string | undefined {
	return IMAGE_CONTENT_TYPES[extension.toLowerCase()]
}
