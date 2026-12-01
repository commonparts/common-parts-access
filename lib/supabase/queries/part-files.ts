import 'server-only'

import { STORAGE_BUCKETS } from '@/constants/app'
import { toStorageReference } from '@/lib/storage/path-utils'
import { mergeImageUrls } from '@/lib/utils/images'
import type { createClient } from '@/lib/supabase/server'
import type { Tables } from '@/types/supabase'

export type DraftPartFile = Pick<Tables<'part_files'>,
  'filename' | 'original_filename' | 'file_type' | 'file_size' | 'file_category' | 'upload_path'>

/** Registers the batch only if the owned draft still has the gallery we read. */
export async function registerDraftPartFiles(
  supabase: Awaited<ReturnType<typeof createClient>>,
  draft: Pick<Tables<'parts'>, 'id' | 'thumbnail_url' | 'images'>,
  files: DraftPartFile[],
  onlyEmptyGallery = false,
) {
  const imageRefs = files.filter(({ file_category }) => file_category === 'image')
    .map(({ upload_path }) => toStorageReference(STORAGE_BUCKETS.MODEL_THUMBNAILS, upload_path))
  const images = imageRefs.length > 0
    ? mergeImageUrls(draft.thumbnail_url, draft.images, imageRefs)
    : draft.images ?? []

  const { data: saved, error } = await supabase.rpc('register_draft_part_files', {
    p_part_id: draft.id,
    p_expected_gallery: { thumbnail_url: draft.thumbnail_url, images: draft.images },
    p_images: images,
    p_files: files,
    p_only_empty_gallery: onlyEmptyGallery,
  })

  return { saved, error, images }
}
