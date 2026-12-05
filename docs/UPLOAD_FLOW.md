# Public Upload Flow

## Overview

The upload flow is the **public** contribution path: a contributor publishes a part **they designed themselves**, and the registry **hosts the files** (issue #293).

That is the whole scope. A part that references a publication made elsewhere — its files left at the source and linked to, never hosted here (#396) — belongs to the [curation tool](CURATION_TOOL.md). The upload flow has no origin selector, no hosting selector, no source-attribution fields and no verification-status control, and its endpoints **reject** a payload that tries to set any of them.

**Route:** `/publish` (under the `(dashboard)` route group), shared with the elsewhere track — see [PUBLISH_FLOW.md](PUBLISH_FLOW.md). Protected by `lib/supabase/middleware.ts` (`/publish` is in `PROTECTED_ROUTE_PREFIXES`); unauthenticated visitors are redirected to `/<locale>/login?redirect=/<locale>/publish`. Any authenticated user may publish. The former `/upload` route is removed, not redirected.

It shares its UX with the curation tool — persistent drafts, a step per concern, a review screen rendering the real part page, and a server-enforced publish gate — because the two flows have the same failure mode: a long form that loses everything when a session breaks.

## Session flow

A session is the shared 5-step stepper rendered by `components/publish/original-track.tsx`, over the shared step components in `components/publish/`. Every step transition **persists to the draft**, so an interrupted session is never lost.

| # | Step | Purpose |
|---|------|---------|
| 1 | **Origin** | Title, category, publication license, and the originality declaration. Creates the draft. |
| 2 | **Files** | Model files (STL/3MF/STEP) and photos, uploaded through the three-phase client pipeline. |
| 3 | **Details** | Short description, instructions, tags, and print metadata. |
| 4 | **Compatibility** | Brand and compatible products, with product creation available inline. |
| 5 | **Review** | Renders the real part page against the draft; publish or save as draft. |

### 1. Origin

The creation minimum: a title, a category, a hostable license, and the declaration. A draft cannot exist without all four.

The license list is filtered to the **hosting whitelist** — commercial use *and* redistribution allowed, and not a NoDerivatives variant — via the shared `isHostableLicense` in `lib/utils/licenses.ts`. Unlike curation, there is **no link-out escape hatch**: this flow only hosts, so an NC/ND part simply cannot be published through it. The shared form hook preselects the first license it loads, which is not necessarily hostable; the tool clears an unhostable preselection so the choice is always explicit.

#### Originality declaration

The contributor's counterpart of the curator's blocking checklist, and the **only blocking check** in this flow. It is one statement covering three clauses (`ATTESTATION_CLAUSES` in `lib/upload/attestation.ts`, worded by the `Attestation` messages): the part is their own design, they hold the right to publish it under the selected license, and the files are published here rather than linked from elsewhere.

It is presented as a single checkbox over an itemized list, not three checkboxes — this is one declaration, and splitting it would invite confirming two thirds of a legal claim.

It is recorded on the row at **creation**, not at publish: a draft in this flow only exists because someone claimed authorship, and pinning `originality_attested_at` there dates the claim to when it was actually made. On resume the checkbox is disabled and the tool notes when the declaration was recorded.

### 2. Files

Model files and photos go through the three-phase client-upload pipeline (`lib/storage/client-upload.ts` → `POST /api/parts/[slug]/files`), which keeps file bytes out of the serverless body-size limit. After the upload, `register_draft_part_files` locks the draft and saves the file rows and gallery together. If the part has left draft status or the gallery changed since registration began, the endpoint returns `409` and leaves the saved files and gallery intact.

Photos are accepted as JPG, PNG, WebP or GIF, up to 8 MB each and 10 per part. The accepted formats have a single source, `FILE_TYPES.IMAGE_FILES` in `constants/app.ts`, read by both the photo picker and the registration check in `POST /api/parts/[slug]/files`; each object is stored with the content type `inferImageContentType` (`lib/storage/image-processing.ts`) maps from its extension (#217).

Before upload, the browser tries to convert JPEG and static PNG photos over 300 kB to WebP, at quality 85 and at most 1,200 pixels on the longest edge. It checks the image header before decoding and keeps the original if the dimensions are unavailable or exceed 16 megapixels. It applies the photo's orientation and keeps the new file only when it is smaller. Browsers without WebP encoding try JPEG for JPEG uploads. Registration records the stored format and size. The same upload path handles new photos on published parts (#565).

The upload button stays disabled until the session is ready — the storage path needs the owner id, which arrives from an async auth call, and without the guard there is a window where a click silently does nothing.

Registered images are shown as a thumbnail grid in canonical order, the first tagged as the thumbnail — the same treatment as curation, so it is obvious the gallery is in place rather than an opaque count.

### 3. Details

Short description, instructions, tags, and print metadata (material, colour, dimensions, print settings, print-time and material-usage estimates). Serialized by the shared `serializePartMetadata` in `lib/utils/part-metadata.ts` — the same serializer curation uses — and validated on the client and server by the shared Zod schemas of `lib/schemas/part-fields.ts` (#483).

### 4. Compatibility

Brand autocomplete (read-only list — brands are curated directly in the DB) and product autocomplete scoped to the brand, reusing `components/ui/combobox.tsx` and `components/forms/create-product-modal.tsx`. Product creation is dedup-guarded (issue #253).

**At least one linked product with a brand is required to publish.** Flow P2 descends brand → product → part. Brand is a picker filter, not a part column (#315): changing it preserves the products already selected, so one part may link to products of several brands. The gate checks that every linked product exists and belongs to a brand.

The curator-facing demand panel is deliberately absent — open part-request counts steer curation priorities, and are not a contributor's concern.

### 5. Review & publish

The review screen renders the **actual part page** (`components/part/part-details.tsx`) against the draft; the part-details API serves the owner their own draft so the preview is faithful. **Publish** calls the gate below and, on success, redirects to `/parts/[slug]`. **Save as draft** exits to the drafts list.

## Publish gate

`publishPublication({ track: 'original', id })` (`lib/actions/publish.ts`, #485) re-validates **everything server-side** — the client cannot bypass it. The action returns `{ ok: false, error, blockers }` unless all hold:

1. A title.
2. A category.
3. The originality declaration is recorded.
4. A license is set and it is hostable (commercial + modification, no NC/ND).
5. At least one registered model file.
6. At least one linked product, and every one of them exists and belongs to a brand.

When every condition holds, the gate sets `status = 'published'` with the service role (`publishDraftPart` in `lib/supabase/queries/publish.ts`), scoped to the part, its owner and `status = 'draft'`; it returns a failure if the part is no longer a draft. The database refuses a status change made with the user's session (`parts_guard_owner_writes`, #422), so the gate is the only way to publish. `POST /api/parts/[slug]/files` only registers files and updates the gallery: it never changes the status (#403).

The review step also mirrors the file and product conditions locally so a blocked publish can be explained before the round trip — the server stays the authority.

## Flow narrowing

`lib/upload/payload.ts` lists the request-body keys the upload actions refuse: `originType`, `fileHostingType`, `verificationStatus`, `sourceUrl`, `sourcePlatform`, `originalAuthor`, `originalAuthorUrl` — each in both camelCase and snake_case. A payload carrying any of them returns a validation failure naming the field, checked by the request schemas of `lib/schemas/upload.ts` before any other check and any database work (#483).

Two decisions worth keeping explicit:

- **Rejected, not stripped.** Silently ignoring a field a caller deliberately sent hides the real answer ("this flow cannot do that") behind a record that quietly isn't what was asked for.
- **Presence, not value.** An explicit `fileHostingType: 'hosted'` is still refused: it is a caller driving a control this flow does not expose, and today's forced value is not a contract.

The narrowing is also expressed in the types — `UploadDraftPatch` has no key for any of these columns — so an action cannot set one even by mistake. `createUploadDraft` sets `origin_type = 'original'`, `file_hosting_type = 'hosted'` and `verification_status = 'unverified'` explicitly rather than relying on column defaults, because the premise of the flow is that these three are not the contributor's to choose. The database holds the same line for any caller using the public API keys: a part is inserted as an unverified draft, and `status`, `verification_status` and `origin_type` cannot be changed afterwards (#422, see [DATA_MODEL.md](DATA_MODEL.md)).

Covered by `lib/upload/payload.test.ts` and `lib/schemas/drafts.test.ts`.

## Persistent drafts

- A draft is a `parts` row with `origin_type = 'original'` and `status = 'draft'`.
- Created on Origin by `savePublication({ operation: 'createOriginal', fields })`; later step transitions use `updateOriginal` with `{ id, fields }`. Only fields present in the payload are written. Metadata fields must be strings when present, so a malformed payload is refused rather than silently clearing a column. React Hook Form retains values between steps; resume restores them with `reset` (#485).
- The drafts list (`GET /api/upload/drafts`) shows the contributor's open drafts, most-recently-touched first, for **Resume**. A resumed session hydrates all form state, metadata and registered images from `GET /api/upload/drafts/[id]`, then opens at the first step holding an unmet publish blocker (`lib/publish/blockers.ts`), falling back to Review.
- **Delete.** Each draft has a bin action (confirmation-gated) that reuses the owner-scoped `DELETE /api/parts/[slug]` — it removes the row and cleans up storage.

Every upload query is scoped `origin_type = 'original'`, mirroring the `'curated'` scoping in `queries/curation.ts`. That single filter is what keeps the flows apart: **original actions cannot mutate a curation draft, and elsewhere actions cannot mutate an upload draft**, in either direction and regardless of who owns the row.

## Edit a published part

The owner can open **Edit** from **My parts** to update the title, description, instructions and photos of a published part (#563). Photo selections apply when the owner saves. Each existing photo can be downloaded before saving a removal. Removing the thumbnail promotes the first retained photo or, if all existing photos were removed, the first newly added photo. An empty gallery uses the placeholder.

The public part page and the editor display the cover first, followed by the remaining photos in their stored order.

The browser uploads new photos directly to Storage. Each save attempt uses fresh paths for the new photos. The save action validates the request, checks the session and calls `edit_published_part` to update the listing and its image registrations in one transaction. The function checks ownership and the revision opened in the form. A stale form asks the owner to reopen the editor.

The browser removes the uploads for an attempt when the server confirms the rejection.

## API endpoints

The reads below require an authenticated session (401 otherwise). Mutations use `savePublication` (`createOriginal` / `updateOriginal`) and `publishPublication` (`track: 'original'`) in `lib/actions/publish.ts`, with the shared schemas of `lib/schemas/publish.ts`. An action returns `{ ok: true, data }` or `{ ok: false, error }`, plus named `blockers` on a failed publication gate. The replaced POST/PATCH handlers and publish route are removed (#485).

| Endpoint | Method | Purpose |
|----------|--------|---------|
| `/api/upload/drafts` | GET | List the caller's open upload drafts (resume). |
| `/api/upload/drafts/[id]` | GET | Full draft state for resume (owner only; `user_id` stripped from the response). |

File registration reuses `POST /api/parts/[slug]/files`; deletion reuses `DELETE /api/parts/[slug]`. Neither is upload-specific.

The [published-part editor](#edit-a-published-part) saves through the `editPublishedPart` Server Action. `PUT /api/parts/[slug]` returns `405`.

`POST /api/parts/upload` — the single-shot endpoint of the old form — is **removed**. It accepted origin type, hosting type and verification status from the client, which is exactly what this flow exists to prevent, and leaving it would have kept a second, unguarded way in. (`/api/parts/upload` now falls through to the `[slug]` route, which does not handle POST.)

## Data model

Migration `supabase/migrations/20260731134450_upload_originality_attestation.sql` (applied to production 2026-07-31).

> The filename timestamp is the version `schema_migrations` recorded, not the one the file was drafted under — `apply_migration` stamps its own. If the two ever diverge, `supabase db push` reads the file as un-applied and runs it again.

**On `parts`:**

| Column | Type | Notes |
|--------|------|-------|
| `originality_attested` | boolean, not null, default false | The declaration was made. **Blocking** condition of the publish gate. |
| `originality_attested_at` | timestamptz | When it was made. |

A DB CHECK ties the pair in **both** directions — `originality_attested = (originality_attested_at is not null)` — so neither a flag without a timestamp nor a timestamp without a flag can be stored. The second direction matters as much as the first: a timestamp alone would date a declaration nobody made.

Plus `idx_parts_owner_origin_status` on `(user_id, origin_type, status, updated_at desc)` — the drafts-list access path, shared with the curation drafts list.

Everything else reuses columns that already existed on `parts`.

The attestation deliberately does **not** reuse `curation_checklist`: that column records a curator's judgement of someone else's part. Conflating it with a contributor's declaration about their own work would make neither auditable.

Rows that predate this flow carry `originality_attested = false`, and are not backfilled — a declaration nobody made should not be recorded as if it had been. Nothing is lost by that: at the time the migration ran every existing part was `origin_type = 'curated'`, so no original upload was left unattested. The flag gates publishing from draft, so already-published parts are unaffected either way.

## What it deliberately does not do

- No link-out. A part whose files live on another platform is curated, not uploaded.
- No source attribution. The uploader is the author; there is no other author to credit.
- No self-declared verification status. New parts are `unverified`; verification is granted by the registry, not claimed by the uploader.
- No `manufacturer` origin. Brand-official uploads need a way to verify a brand identity, which does not exist yet.
- No contributor-facing brand creation; brands stay DB-curated.

## References

- `docs/CURATION_TOOL.md` — the flow for parts published elsewhere
- `docs/user-flows.md` — Flow P2 (why a linked product is required), Flow P3
- Issues #293 (this flow), #253 (entity dedup), #254 (curation tool)
