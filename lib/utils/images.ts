/**
 * Sorts an array of image URLs alphanumerically by filename, numeric-aware.
 * Defines the order stored when registering draft photos.
 */
export function sortImageUrls(urls: string[]): string[] {
  return [...urls].sort((a, b) => {
    const fa = a.split('/').pop() ?? a
    const fb = b.split('/').pop() ?? b
    return fa.localeCompare(fb, undefined, { numeric: true, sensitivity: 'base' })
  })
}

/** Puts the cover first and preserves the stored order of the remaining photos. */
export function getPartImageReferences(thumbnail: string | null | undefined, images: string[] | null): string[] {
  return [...new Set([thumbnail ?? '', ...(images ?? [])].filter(Boolean))]
}

/**
 * Merges a part's current thumbnail and gallery with newly registered image
 * URLs (deduplicated) and returns the canonical display order. The first
 * entry becomes the thumbnail. Shared by every write path that registers
 * images so thumbnail selection can never diverge between them.
 */
export function mergeImageUrls(
  currentThumbnail: unknown,
  currentImages: unknown,
  newUrls: string[],
): string[] {
  const existingImages = Array.isArray(currentImages)
    ? currentImages.filter((img): img is string => typeof img === 'string')
    : []
  return sortImageUrls(getPartImageReferences(
    typeof currentThumbnail === 'string' ? currentThumbnail : null,
    [...existingImages, ...newUrls],
  ))
}

/**
 * True when an image URL points to a GIF, judged by the extension of its
 * path (query string and fragment ignored, so signed URLs work). Stored
 * images always keep their extension: uploads and curation imports both name
 * the object after the source file.
 */
export function isGifUrl(url: string): boolean {
  let pathname: string
  try {
    pathname = new URL(url, 'https://placeholder.invalid').pathname
  } catch {
    return false
  }
  return pathname.toLowerCase().endsWith('.gif')
}
