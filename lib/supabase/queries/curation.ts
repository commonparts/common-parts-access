import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { ensureUniquePartSlug } from '@/lib/supabase/queries/part'
import { CURATED_FILE_HOSTING_TYPE } from '@/lib/curation/hosting'
import { VALIDATION_LIMITS } from '@/lib/utils/constants'
import { narrowPartRow } from '@/lib/supabase/rows'
import type { PartDraftColumns } from '@/lib/schemas/drafts'
import type { TablesInsert } from '@/types/supabase'
import type { CurationChecklist, CurationCriterionKey, Part } from '@/types/database'

// Full field set the curation tool reads back into a resumed session.
// user_id must stay in this list: the draft routes' ownership check compares
// it against the session user, and an absent field reads as undefined — which
// made every draft 404 for its own owner (bug found 2026-07-18).
const CURATION_DRAFT_SELECT = `
  id, name, slug, user_id, description, instructions, status, origin_type,
  category_id, license_id, tags, thumbnail_url, images,
  source_url, source_platform, original_author, original_author_url, source_license_comparison,
  verification_status, file_hosting_type,
  material, color, dimensions, print_settings,
  estimated_print_time, estimated_material_usage,
  needs_verification, needs_print_settings, needs_photo, needs_instructions,
  needs_category, needs_legal_review, legal_review_justification,
  curation_checklist, created_at, updated_at
`

// Drafts list is a picker, not a browse surface — a hard cap is enough.
const DRAFTS_LIST_LIMIT = 50

// Linked-product reads take the whole list a draft can hold: a shorter read
// would drop links on resume and re-insert existing ones on save.
const PRODUCT_LINKS_LIMIT = VALIDATION_LIMITS.PART.PRODUCTS_MAX_COUNT

export type SourceUrlMatch = Pick<Part, 'id' | 'name' | 'slug' | 'status'>

/**
 * Finds a part with the given source_url — the duplicate check behind the
 * source step (unique index idx_parts_source_url enforces this at the DB).
 * RLS scope: published parts plus the caller's own rows. A draft owned by a
 * different user is invisible here but still rejected by the unique index on
 * insert, which callers must handle.
 */
export async function findPartBySourceUrl(sourceUrl: string): Promise<SourceUrlMatch | null> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('parts')
    .select('id, name, slug, status')
    .eq('source_url', sourceUrl)
    .limit(1)
    .maybeSingle()

  if (error) throw error
  return data ? narrowPartRow(data) : null
}

export type CurationDraftListItem = Pick<
  Part,
  'id' | 'name' | 'slug' | 'source_url' | 'source_platform' | 'curation_checklist' | 'updated_at'
> & { source_platform_name: string | null }

/**
 * Lists the caller's curated drafts, most recently touched first, so an
 * interrupted session can be resumed. RLS restricts rows to the owner; the
 * explicit user filter documents intent and keeps the query index-friendly.
 */
export async function listCurationDrafts(userId: string): Promise<CurationDraftListItem[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('parts')
    .select('id, name, slug, source_url, source_platform, curation_checklist, updated_at, source_platforms(name)')
    .eq('user_id', userId)
    .eq('origin_type', 'curated')
    .eq('status', 'draft')
    .order('updated_at', { ascending: false })
    .limit(DRAFTS_LIST_LIMIT)

  if (error) throw error
  return (data ?? []).map(({ source_platforms, ...draft }) => ({
    ...narrowPartRow(draft),
    source_platform_name: source_platforms?.name ?? null,
  }))
}

/** The parts columns read by CURATION_DRAFT_SELECT. */
type CurationDraftColumns =
  | 'id' | 'name' | 'slug' | 'user_id' | 'description' | 'instructions' | 'status' | 'origin_type'
  | 'source_license_comparison' | 'category_id' | 'license_id' | 'tags' | 'thumbnail_url' | 'images'
  | 'source_url' | 'source_platform' | 'original_author' | 'original_author_url'
  | 'verification_status' | 'file_hosting_type'
  | 'material' | 'color' | 'dimensions' | 'print_settings'
  | 'estimated_print_time' | 'estimated_material_usage'
  | 'needs_verification' | 'needs_print_settings' | 'needs_photo' | 'needs_instructions'
  | 'needs_category' | 'needs_legal_review' | 'legal_review_justification'
  | 'curation_checklist' | 'created_at' | 'updated_at'

export type CurationDraft = Pick<Part, CurationDraftColumns> & {
  product_ids: string[]
  model_file_count: number
  image_file_count: number
}

/**
 * Loads one curated draft with its linked product ids and registered file
 * counts — everything the tool needs to resume a session. Returns null when
 * the row does not exist or belongs to another user (RLS hides it).
 */
export async function getCurationDraft(id: string): Promise<CurationDraft | null> {
  const supabase = await createClient()

  const { data: part, error } = await supabase
    .from('parts')
    .select(CURATION_DRAFT_SELECT)
    .eq('id', id)
    .eq('origin_type', 'curated')
    .maybeSingle()

  if (error) throw error
  if (!part) return null

  const [{ data: links, error: linksError }, { data: files, error: filesError }] = await Promise.all([
    supabase.from('part_products').select('product_id').eq('part_id', id).limit(PRODUCT_LINKS_LIMIT),
    supabase.from('part_files').select('id, file_category').eq('part_id', id).limit(100),
  ])

  if (linksError) throw linksError
  if (filesError) throw filesError

  const fileRows = files ?? []
  return {
    ...narrowPartRow(part),
    product_ids: (links ?? []).map((l) => l.product_id),
    model_file_count: fileRows.filter((f) => f.file_category === 'model').length,
    image_file_count: fileRows.filter((f) => f.file_category === 'image').length,
  }
}

export interface CreateCurationDraftInput {
  sourceLicenseComparison?: Part['source_license_comparison']
  name: string
  sourceUrl: string
  originalAuthor: string
  /** The license chosen at the source (#374). */
  licenseId: string
  sourcePlatform?: string | null
  originalAuthorUrl?: string | null
}

/**
 * Creates the persistent draft row as soon as the source step is complete.
 * origin_type 'curated' requires source_url + original_author + license_id
 * at the DB level (curated_requires_source), which is why
 * these three are the creation minimum — everything else arrives via PATCH.
 * The draft is always link_out: a part published elsewhere is referenced,
 * never hosted (#396). The session writes under the owner RLS policy unless
 * there is a verified comparison. That write uses the service role and sets
 * the authenticated owner and draft status explicitly.
 */
export async function createCurationDraft(
  userId: string,
  input: CreateCurationDraftInput,
): Promise<{ id: string; slug: string }> {
  const supabase = await createClient()
  const slug = await ensureUniquePartSlug(input.name, supabase)
  const row: TablesInsert<'parts'> = {
    name: input.name,
    slug,
    user_id: userId,
    status: 'draft',
    origin_type: 'curated',
    source_url: input.sourceUrl,
    source_platform: input.sourcePlatform ?? null,
    original_author: input.originalAuthor,
    original_author_url: input.originalAuthorUrl ?? null,
    license_id: input.licenseId,
    source_license_comparison: input.sourceLicenseComparison,
    file_hosting_type: CURATED_FILE_HOSTING_TYPE,
    // A fresh draft has confirmed nothing yet: every completeness flag
    // starts set and is cleared by explicit confirmation in the Flags step.
    // The column default (false) is for non-curated rows, where the flags
    // do not apply. needs_legal_review stays false — it is a manual
    // escalation, not a completeness confirmation.
    needs_verification: true,
    needs_print_settings: true,
    needs_photo: true,
    needs_instructions: true,
    needs_category: true,
  }
  const insert = input.sourceLicenseComparison != null
    ? createAdminClient().from('parts').insert(row)
    : supabase.from('parts').insert(row)
  const { data, error } = await insert
    .select('id, slug')
    .single()

  if (error) throw error
  return data
}

/**
 * Column-shaped patch for a curated draft; only defined keys are written.
 * `status` is absent: a draft is published by the publish gate only (#403).
 */
export type CurationDraftPatch = PartDraftColumns & {
  category_id?: string | null
  license_id?: string
  source_license_comparison?: Part['source_license_comparison']
  source_platform?: string | null
  original_author?: string
  original_author_url?: string | null
  file_hosting_type?: typeof CURATED_FILE_HOSTING_TYPE
  curation_checklist?: CurationChecklist
  needs_verification?: boolean
  needs_print_settings?: boolean
  needs_photo?: boolean
  needs_instructions?: boolean
  needs_category?: boolean
  needs_legal_review?: boolean
  legal_review_justification?: string | null
}

/**
 * Applies a partial update to a curated draft and, when productIds is given,
 * syncs part_products to exactly that set. Only the write carrying a verified
 * comparison uses the service role. It stays restricted to the authenticated
 * owner's curated drafts. Product links continue to use the session and RLS.
 */
export async function updateCurationDraft(
  id: string,
  userId: string,
  patch: CurationDraftPatch,
  productIds?: string[],
): Promise<void> {
  const supabase = await createClient()

  if (Object.keys(patch).length > 0) {
    const writer = patch.source_license_comparison != null ? createAdminClient().from('parts') : supabase.from('parts')
    const { data, error } = await writer
      .update(patch)
      .eq('id', id)
      .eq('user_id', userId)
      .eq('origin_type', 'curated')
      .eq('status', 'draft')
      .select('id')
      .maybeSingle()

    if (error) throw error
    if (!data) throw new Error('The curated draft is no longer editable')
  }

  if (productIds) {
    const { data: existing, error: readError } = await supabase
      .from('part_products')
      .select('product_id')
      .eq('part_id', id)
      .limit(PRODUCT_LINKS_LIMIT)

    if (readError) throw readError

    const current = new Set((existing ?? []).map((l) => l.product_id))
    const target = new Set(productIds)
    const toAdd = productIds.filter((pid) => !current.has(pid))
    const toRemove = [...current].filter((pid) => !target.has(pid))

    if (toRemove.length > 0) {
      const { error } = await supabase
        .from('part_products')
        .delete()
        .eq('part_id', id)
        .in('product_id', toRemove)
      if (error) throw error
    }

    if (toAdd.length > 0) {
      const { error } = await supabase
        .from('part_products')
        .insert(toAdd.map((pid) => ({ part_id: id, product_id: pid })))
      if (error) throw error
    }
  }
}

export interface CurationRejectionInput {
  sourceUrl: string
  reason: string
  failedCriteria: CurationCriterionKey[]
}

/**
 * Records a curation rejection for traceability. Insert-only: the
 * "Authenticated can record rejections" RLS policy pins created_by to the
 * session user.
 */
export async function insertCurationRejection(
  userId: string,
  input: CurationRejectionInput,
): Promise<void> {
  const supabase = await createClient()
  const { error } = await supabase.from('curation_rejections').insert({
    source_url: input.sourceUrl,
    reason: input.reason,
    failed_criteria: input.failedCriteria,
    created_by: userId,
  })

  if (error) throw error
}
