import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getCurationDraft } from '@/lib/supabase/queries/curation'
import { downloadSourceImage, numberedImageFilename, resolveSourceGallery } from '@/lib/curation/source-images'
import { inferImageContentType } from '@/lib/storage/image-processing'
import { optimizeImportedJpeg } from '@/lib/storage/jpeg-optimization.server'
import { PART_UPLOAD_LIMITS } from '@/lib/storage/file-validation'
import { mergeImageUrls } from '@/lib/utils/images'
import { resolveStorageUrls } from '@/lib/storage/url'
import { toStorageReference } from '@/lib/storage/path-utils'
import { isValidUuid } from '@/lib/utils/validation'
import { MAX_FILENAME_LENGTH, STORAGE_BUCKETS } from '@/constants/app'
import { getApiTranslations } from '@/lib/api/translations'

export const runtime = 'nodejs'

// POST /api/curation/drafts/[id]/import-images — imports the source's
// gallery images into the draft: downloaded server-side, stored under
// numbered filenames (00-…, 01-…) so the canonical filename sort makes the
// source's first image the thumbnail and preserves the slideshow order.
// Best-effort per image: an unreachable or invalid image is skipped and
// logged with its reason, never a failure of the whole import. Printables
// sources, and Thingiverse sources when THINGIVERSE_APP_TOKEN is set (#431).
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const t = await getApiTranslations(request)
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      return NextResponse.json({ error: t('signInRequired') }, { status: 401 })
    }

    const { id } = await context.params
    if (!isValidUuid(id)) {
      return NextResponse.json({ error: t('draftNotFound') }, { status: 404 })
    }
    const draft = await getCurationDraft(id)
    if (!draft || draft.user_id !== user.id) {
      return NextResponse.json({ error: t('draftNotFound') }, { status: 404 })
    }
    if (draft.status !== 'draft') {
      return NextResponse.json({ error: t('onlyDraftsImportImages') }, { status: 409 })
    }

    // Idempotency: the import targets a fresh draft. Once any image exists
    // (imported or manual), re-running would duplicate or reorder — skip.
    if (draft.image_file_count > 0) {
      return NextResponse.json({ imported: 0, images: resolveStorageUrls(draft.images), skipped: t('imagesAlreadyRegistered') })
    }

    // resolveSourceGallery checks the source URL host before reading its path as an id.
    const gallery = draft.source_url ? resolveSourceGallery(draft.source_url) : null
    if (!gallery) {
      return NextResponse.json(
        { error: t('imageImportUnavailable') },
        { status: 400 },
      )
    }

    const imageUrls = (await gallery.listImageUrls()).slice(0, PART_UPLOAD_LIMITS.maxThumbnailFiles)
    if (imageUrls.length === 0) {
      return NextResponse.json({ imported: 0, images: resolveStorageUrls(draft.images) })
    }

    const fileRows: {
      part_id: string
      filename: string
      original_filename: string
      file_type: string
      file_size: number
      file_category: 'image'
      upload_path: string
    }[] = []
    // Storage reference of each imported image, in import order, for the
    // gallery: relative `bucket/path`, resolved at the API boundary (#56).
    const importedImageRefs: string[] = []

    for (const imageUrl of imageUrls) {
      // Numbering follows successful imports so the sequence stays gapless
      // even when an individual image is skipped.
      const filename = numberedImageFilename(fileRows.length, imageUrl)
      if (!filename) continue

      const download = await downloadSourceImage(imageUrl, gallery.downloadHeaders)
      if (!download.ok) {
        console.error(`Image import: skipped ${filename} (${download.reason})`)
        continue
      }
      const extension = filename.slice(filename.lastIndexOf('.'))
      const bytes = await optimizeImportedJpeg(download.bytes, extension)
      const path = `${user.id}/${id}/thumbnails/${filename}`
      const { error: uploadError } = await supabase.storage
        .from(STORAGE_BUCKETS.MODEL_THUMBNAILS)
        .upload(path, bytes, {
          upsert: false,
          contentType: inferImageContentType(extension) ?? 'image/jpeg',
        })
      if (uploadError) {
        console.error(`Image import: upload failed for ${filename}`, uploadError)
        continue
      }

      importedImageRefs.push(toStorageReference(STORAGE_BUCKETS.MODEL_THUMBNAILS, path))
      const originalName = imageUrl.split('/').pop() ?? filename
      fileRows.push({
        part_id: id,
        filename,
        original_filename: originalName.slice(0, MAX_FILENAME_LENGTH),
        file_type: extension.replace(/^\./, ''),
        file_size: bytes.byteLength,
        file_category: 'image',
        upload_path: path,
      })
    }

    if (fileRows.length === 0) {
      return NextResponse.json({ imported: 0, images: resolveStorageUrls(draft.images) })
    }

    const { error: insertError } = await supabase.from('part_files').insert(fileRows)
    if (insertError) {
      console.error('Image import: failed to register files', insertError)
      // Best-effort storage rollback so a retry does not hit upsert conflicts.
      await supabase.storage
        .from(STORAGE_BUCKETS.MODEL_THUMBNAILS)
        .remove(fileRows.map((f) => f.upload_path))
        .catch(() => {})
      return NextResponse.json({ error: t('imageImportFailed') }, { status: 500 })
    }

    const sortedImages = mergeImageUrls(draft.thumbnail_url, draft.images, importedImageRefs)
    const { error: updateError } = await supabase
      .from('parts')
      .update({ images: sortedImages, thumbnail_url: sortedImages[0] })
      .eq('id', id)
    if (updateError) {
      console.error('Image import: failed to update part thumbnail', updateError)
    }

    return NextResponse.json({ imported: fileRows.length, images: resolveStorageUrls(sortedImages) })
  } catch (error) {
    console.error('Curation image import failed', error)
    return NextResponse.json({ error: t('serverError') }, { status: 500 })
  }
}
