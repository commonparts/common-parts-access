const INVALID_CHARS_REGEX = /[^A-Za-z0-9._-]/g

export const JPEG_MAX_EDGE = 1600
export const JPEG_QUALITY = 82
const JPEG_OPTIMIZATION_THRESHOLD_BYTES = 300_000

export function shouldOptimizeJpeg(extension: string, size: number): boolean {
	return size > JPEG_OPTIMIZATION_THRESHOLD_BYTES && inferImageContentType(extension) === 'image/jpeg'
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
