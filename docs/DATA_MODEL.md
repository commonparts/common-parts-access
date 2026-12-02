# Data Model

Current schema of the Common Parts Access database (Supabase, PostgreSQL), as of v1.2.0 (October 2026). For how it got here, see [DATA_MODEL_EVOLUTION.md](./DATA_MODEL_EVOLUTION.md) (historical).

There is one database, production, behind every environment. Schema changes are SQL files in `supabase/migrations/`: additive ones are applied before their PR is merged into `dev`, destructive ones automatically when the release is merged into `main` (see [DEV_STRATEGY.md](./DEV_STRATEGY.md#database-schema-supabase)). Every table in `public` has RLS enabled, and the Data API reaches a table only through explicit grants (see [Data API grants](#data-api-grants)).

The TypeScript types of this schema are generated into `types/supabase.ts` (`npm run db:types`) and are regenerated in the same PR as the migration that changes the schema; see [Generated types](./DEV_STRATEGY.md#generated-types) (#483). The text columns restricted by a CHECK constraint and the jsonb columns are typed loosely by the generator; their domains are in `types/database.ts`, and the jsonb shapes are the Zod schemas of `lib/schemas/part-fields.ts`.

---

## Entities at a glance

```
brands ─┐
        ├─< products >─┐                      categories (tree: parent_id, path)
        │      │       │                            │
        │      │       └─< product_references       │
        │      │                                    │
        │      └─< part_products >── parts >────────┘
        │              │               │
        │              └─ print_reports┤
        │                              ├─< part_files
        │                              ├─< part_views / part_downloads / part_source_clicks (anonymous)
        │                              ├─< part_likes / part_comments (hidden, #322)
        │                              └── licenses (license_id)
        │
products ─< part_requests        user_profiles ─< parts (user_id)
search_misses (standalone)       curation_rejections (standalone)
feedback (agent pipeline)        source_platforms (reference list)
```

A part fits one or more products through `part_products`. A part has no brand of its own: its brands are the brands of the products it fits (#315). A product belongs to exactly one brand and one category.

---

## Catalog

### `parts`
A spare part record (renamed from `models` in #314).

| Group | Columns |
|---|---|
| Identity | `id`, `name`, `slug` (unique), `description`, `part_name`, `part_number`, `tags`, `category_id` |
| Owner | `user_id` → `user_profiles` (the account that added it); null once that account is deleted (`ON DELETE SET NULL`, #178) |
| Lifecycle | `status`: `draft` / `published` / `archived` |
| Origin | `origin_type`: `original` / `curated` / `manufacturer`; `file_hosting_type`: `hosted` / `link_out` (a `curated` part is always `link_out`: check `parts_curated_link_out` and the curation routes — #396, #422) |
| Attribution | `source_url`, `source_platform`, `source_published_at`, `original_author`, `original_author_url`, `source_license_comparison` |
| Licensing | `license_id` → `licenses`: the licence of the part. For a `curated` part, the licence chosen at the source; one licence per part (#374) |
| Print data | `material`, `color`, `dimensions` (jsonb), `print_settings` (jsonb), `estimated_print_time`, `estimated_material_usage`, `instructions`, `notes` |
| Media | `thumbnail_url`, `images`: storage references, resolved to public URLs at the API boundary (see Storage references below) |
| Trust | `verification_status`: `unverified` / `author_tested` / `community_validated` / `certified` |
| Counters (trigger-maintained) | `view_count`, `like_count`, `makes_count`. Downloads have no counter on the part: they are rows in `part_downloads` (#373). |
| Curation | `curation_checklist` (jsonb), `needs_verification`, `needs_print_settings`, `needs_photo`, `needs_instructions`, `needs_category`, `needs_legal_review`, `legal_review_justification` |
| Upload | `originality_attested`, `originality_attested_at` |

`parts.source_license_comparison` is nullable JSONB containing a source URL, selected license ID, source observation and saved status (`match`, `mismatch` or `missing`). A row trigger restricts comparison writes to the trusted server path and clears the result if its URL or selected license no longer matches the row (#579).

A `curated` part requires `source_url`, `original_author` and `license_id` (check `curated_requires_source`). `source_license_id` and its foreign key are dropped by `20261013160000_drop_parts_source_license_id.sql`, applied with the release; until then the check accepts either licence column (#374).

**Owner writes are guarded (#422).** The RLS policy "Users can manage own parts" grants `ALL` on the owner's rows, with no column restriction. The `parts_guard_owner_writes` trigger (`BEFORE INSERT OR UPDATE`, function `guard_parts_owner_writes()`, security invoker) restricts what the `anon` and `authenticated` roles may write:

- on insert, `status` must be `draft` and `verification_status` must be `unverified`;
- on update, `status`, `verification_status` and `origin_type` cannot change.

A refused write raises SQLSTATE `42501`. The caller is identified by `current_user`, the role PostgREST switches to for the request. The service role, maintenance sessions (`postgres`) and the `postgres`-owned security definer counter functions are not restricted. The two publish gates therefore perform the `draft` → `published` transition with the service role (`publishDraftPart` in `lib/supabase/queries/publish.ts`), after validating the draft with the user's session. Archiving and unpublishing are not implemented.

Publication rules per track are in [PUBLISH_FLOW.md](./PUBLISH_FLOW.md), [UPLOAD_FLOW.md](./UPLOAD_FLOW.md) and [CURATION_TOOL.md](./CURATION_TOOL.md).

### `products`
A commercial product a part fits ("OneBlade Pro"). Flat: no families or variants (#264).

- `id`, `name`, `slug`, `brand_id`, `category_id`, `description`, `release_year`, `discontinued`, `image_url`
- `parts_count`: published parts linked to it (trigger-maintained)
- `open_requests_count`: open `part_requests` rows (trigger-maintained, #321)
- `is_listed`: generated, `parts_count > 0 or open_requests_count > 0`. The single visibility predicate for public listings.

Products are created during publishing, guarded against normalized-name duplicates at the API layer (#279).

### `product_references`
The values a product is known by (#316): manufacturer references, regional commercial names, barcodes.

- `value` (as displayed), `normalized_value` (generated by `normalize_product_reference()`: uppercase, no spaces, hyphens, slashes or dots)
- `type`: `manufacturer_ref` / `commercial_name` / `ean`
- `region` (ISO 3166-1 alpha-2, null = every region), `language` (BCP 47)
- `source`: `curation` / `search` / `import`
- `status`: `pending` / `validated` / `rejected` (#320). Only `validated` rows are publicly readable.
- Unique on (`product_id`, `normalized_value`, `type`).

See [PRODUCT_COMPATIBILITY.md](./PRODUCT_COMPATIBILITY.md).

### `part_products`
Part–product compatibility. Primary key (`part_id`, `product_id`).

- `evidence_level`: `declared` / `confirmed` / `disputed` (#317)
- `works_count`, `works_with_adjustments_count`, `does_not_work_count` (#318)

All four columns are server-owned: clients may only write `part_id` and `product_id`.

### `brands`
`id`, `name`, `slug`, `description`, `logo_url`, `website_url`, `founded_year`, `country`, `verified`. Read-only in the app: brands are curated in the Supabase dashboard.

### `categories`
A tree: `parent_id`, `level`, and a materialized `path` ending with a slash (`/kitchen/cooker/`), used for subtree prefix checks. Also `name` (English), `name_fr` (French, nullable, never blank: `categories_name_fr_not_blank`; #502), `slug` (the same in every locale), `description`, `icon`. See [I18N.md](./I18N.md#category-names).

`ords_category_id` is a nullable integer holding the [Open Repair Data Standard v0.3 product category ID](https://standard.openrepair.org/standard.html#product-category-values) (#323). The migration `20261108150930_category_ords_identifiers.sql` only adds and documents the column; it contains no category mappings or taxonomy coverage guard. ORDS assignments are category data maintained directly in the database. All 140 existing categories have been reviewed, regardless of visibility or part count: 101 carry an ORDS identifier and 39 stay null. Mappings never depend on whether a category contains parts and are never inherited from a parent. Existing category read policies and grants cover the column.

Specific ORDS classes take precedence over aggregate classes: lawnmowers and fitness machines use Large home electrical (17), tool batteries/chargers use Battery/charger/adapter (2), and lighting under Furniture uses Lamp (15). Broad electrical-only groups spanning several ORDS classes use Misc (18), including generic cameras that do not distinguish compact cameras from DSLR/video cameras. Cars, bikes, non-electrical products, mixed electrical/non-electrical groupings and unspecified product types stay null; electrical children are mapped explicitly. Every category added later needs the same scope review and closest ORDS class, including when it has no parts.

Future data exports must include `ords_category_id` alongside the local category name/slug, preserving explicit nulls rather than replacing them with ORDS Misc (18), which is reserved for electrical products. No data export endpoint is implemented.

### `licenses`
`spdx_id`, `name`, `short_name`, `url`, and the flags `allows_redistribution`, `requires_attribution`, `allows_commercial`, `is_copyleft`, which drive hosting eligibility (`isHostableLicense` in `lib/utils/licenses.ts`).

### `source_platforms`
External platforms parts come from: `slug`, `name`, `base_url`, `logo_url`, `import_supported`, `active`.

### `part_files`
Files attached to a part: `filename`, `original_filename`, `file_type`, `file_size`, `file_category`, `upload_path` (storage path, source of truth), `checksum`. `upload_path` is relative to the bucket of `file_category`: `model` → `model-files`, `image` → `model-thumbnails` (`partFileBucket()` in `lib/storage/path-utils.ts`). Storage buckets keep their historical ids `model-files` and `model-thumbnails`. The former `file_url` column, which held the full public URL, is dropped by `20261105125752_relative_storage_references.sql` (#56). See [FILE_DOWNLOADS.md](./FILE_DOWNLOADS.md).

`register_draft_part_files` locks an owned draft and rechecks its gallery and file limits before inserting file rows and updating its gallery in one transaction. The function runs as the caller under the existing owner policies on `parts` and `part_files`.

From `/my-parts`, the owner of a published part can edit its title, description, instructions and gallery. The `edit_published_part` invoker function locks the part and checks the owner and `updated_at` before saving the part and its image registrations together. The `delete_part_with_media` invoker function takes the same lock and returns the associated file paths while deleting the part in the same transaction. Storage cleanup follows the commits.

#### Storage references
`parts.thumbnail_url`, `parts.images`, `products.image_url`, `user_profiles.avatar_url` and `collections.thumbnail_url` hold storage references: a relative `bucket/path` (for example `model-thumbnails/{userId}/{partId}/thumbnails/00-front.jpg`), never the storage host (#56). The application writes them with `toStorageReference()` (`lib/storage/path-utils.ts`). A product image reference sent by the client is accepted only in the user's own folder of `product-thumbnails` (`isOwnStorageReference()`). Every read that returns them to a client resolves them with `resolveStorageUrl()` / `resolveStorageUrls()` (`lib/storage/url.ts`) to `{NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/{bucket}/{path}`; a full URL, such as an external avatar, is returned unchanged. Rows written before #56 held full public URLs; `20261105125752_relative_storage_references.sql` rewrote them to relative references. A Supabase public URL written by a release older than #479 is still read correctly, since a full URL is returned unchanged.

---

## Evidence and demand

### `print_reports`
Whether a printed part worked on one compatible product (#318). One row per reporter per part–product pair; reporting again replaces the earlier report.

- `result`: `works` / `works_with_adjustments` / `does_not_work`
- `product_reference_id` (optional), `comment` (optional, not public)
- `reporter_hash`: SHA-256 of a random cookie id, or of the user id when signed in. Never an IP address.
- `user_id` (nullable, `ON DELETE SET NULL`)

RLS on with no policy: written only through `submit_print_report()` by the service role.

### `part_requests`
Demand for a part on a product ("Request this part"). `product_id`, `raw_query`, `description`, `user_id` (nullable), `page_url`, `status`: `open` / `fulfilled` / `dismissed`, `fulfilled_by_part_id`. Never creates a GitHub issue.

### `search_misses`
Unserved searches submitted on `/search` (#320, #452): `raw_query`, `normalized_query` (generated), `outcome` (`no_results` / `approximate` / `no_parts`, default `no_results`; see [SEARCH.md](./SEARCH.md#unserved-searches-320-452)), `locale` (from Accept-Language), `created_at`. No IP, user id or session id. RLS on with no policy: inserted by the service role. A row is written on each render of an unserved `/search` page, so a reload logs the search again; `fetch_top_search_misses()` therefore counts distinct UTC days per query, not rows (#456).

### `curation_rejections`
Sources rejected in the curation tool: `source_url`, `reason`, `failed_criteria`, `created_by` (nullable, `ON DELETE SET NULL`).

---

## Activity

| Table | Contents | Visitor data |
|---|---|---|
| `part_views` | `part_id`, `viewed_at` | None (#324). See [PART_VIEWS.md](./PART_VIEWS.md). |
| `part_downloads` | `part_id`, `file_id` (null for archive), `downloaded_at` | None (#324). See [FILE_DOWNLOADS.md](./FILE_DOWNLOADS.md). |
| `part_source_clicks` | `part_id`, `context` (`part_page` / `card`), `clicked_at` | None (#375). See [SOURCE_CLICKS.md](./SOURCE_CLICKS.md). |
| `part_likes` | `user_id`, `part_id`, `liked_at` | User id, null once the account is deleted. UI hidden (#322). See [PART_LIKES.md](./PART_LIKES.md). |
| `part_comments` | `user_id`, `part_id`, `parent_id`, `content` | User id, null once the account is deleted. No UI. |
| `collections`, `collection_parts` | User collections of parts | User id; deleted with the account. No UI. |

---

## Users and pipeline

- `user_profiles`: `id` (= `auth.users.id`, cascade delete), `username`, `display_name`, `bio`, `avatar_url`, `website_url`, `location`, `reputation_score`, `verified_maker`. Created by the `on_auth_user_created` trigger, see [USER_PROFILE_SETUP.md](./USER_PROFILE_SETUP.md).
- `feedback`: entry point of the agent pipeline, see [DEV_STRATEGY.md](./DEV_STRATEGY.md#database-schema-supabase).

On account deletion (#178), foreign keys to `user_profiles` behave as follows:

| Column | On delete |
|---|---|
| `parts.user_id`, `part_likes.user_id`, `part_comments.user_id`, `curation_rejections.created_by` | `SET NULL` (published parts stay, anonymized) |
| `feedback.user_id`, `part_requests.user_id`, `print_reports.user_id` | `SET NULL` |
| `collections.user_id` | `CASCADE` (`collection_parts` cascades from `collections`) |

The account deletion action removes the user's unpublished parts with their files and deletes the avatar. It then calls `release_storage_ownership(p_user_id)` (security definer, service role only) to clear `owner` and `owner_id` on the remaining Storage objects before Supabase Auth deletes the user. The `user_profiles_delete_unpublished_parts` trigger (`BEFORE DELETE` on `user_profiles`) deletes any unpublished part still owned by the user, so only published parts outlive their owner. See [ACCOUNT_DELETION_POLICY.md](./ACCOUNT_DELETION_POLICY.md).

---

## Database functions called by the app

| Function | Purpose | Doc |
|---|---|---|
| `search_all` | Grouped search over products, parts and brands | [SEARCH.md](./SEARCH.md) |
| `search_product_candidates` | Products matching a query across the whole catalog | [SEARCH.md](./SEARCH.md) |
| `fetch_top_search_misses`, `fetch_pending_product_references` | `/dashboard/search-demand`, curators only | [SEARCH.md](./SEARCH.md) |
| `fetch_browse_nav`, `fetch_category_page`, `fetch_brand_nav` | Navigation aggregates | [BROWSE_NAVIGATION.md](./BROWSE_NAVIGATION.md) |
| `fetch_part_request_counts` | Open demand per product | [CURATION_TOOL.md](./CURATION_TOOL.md) |
| `submit_print_report` | The only write path for print reports | [PRODUCT_COMPATIBILITY.md](./PRODUCT_COMPATIBILITY.md) |
| `release_storage_ownership` | Clears Storage ownership before an account is deleted (service role only) | [ACCOUNT_DELETION_POLICY.md](./ACCOUNT_DELETION_POLICY.md) |
| `normalize_product_reference`, `fold_search_text` | Shared normalization rules | [SEARCH.md](./SEARCH.md) |
| `localized_name` | A category name in a locale, used by the navigation and search functions | [I18N.md](./I18N.md#category-names) |

---

## Data API grants

The Data API (PostgREST, supabase-js) reaches a table or function only when the calling role holds a privilege on it; RLS then filters the rows. Since #131, those privileges are granted explicitly in migrations instead of coming from the schema defaults.

- **Default privileges.** Tables and sequences created by `postgres` in `public` receive no privilege for `anon`, `authenticated` or `service_role` (applied in #131, ahead of the Supabase platform change of October 30, 2026). A migration that creates a table grants its privileges in the same file. Primary keys are `uuid`; an `identity` column needs no sequence privilege, a `serial` column needs `USAGE` on its sequence for every role that inserts. Function defaults are unchanged: a new function is executable by `PUBLIC` unless its migration revokes it.
- **Client roles.** `anon` and `authenticated` receive, per table, the commands that at least one RLS policy lets them use. A policy on role `public` applies to both.
- **Service role.** `service_role` has `SELECT`, `INSERT`, `UPDATE`, `DELETE` on every table. It bypasses RLS and is reached only server-side through the secret key (`lib/supabase/admin.ts`, Edge Functions; #436).

| Table | `anon` | `authenticated` |
|---|---|---|
| `brands`, `categories`, `licenses`, `source_platforms`, `product_references` | select | select |
| `products` | select | select, insert |
| `parts`, `part_files`, `part_comments`, `collections`, `collection_parts` | select, insert, update, delete | select, insert, update, delete |
| `part_products` | select, delete, insert on `part_id`, `product_id` only (#317) | same as `anon` |
| `part_views`, `part_downloads`, `feedback` | select, insert | select, insert |
| `part_requests`, `part_source_clicks` | insert | insert |
| `curation_rejections` | none | select, insert |
| `user_profiles` | select, insert, update | select, insert, update |
| `part_likes` | select, insert, delete | select, insert, delete |
| `print_reports`, `search_misses` | none | none |

The privileges that every table received under the former defaults (for example `DELETE` on `brands` for `anon`) were not revoked by #131, nor was the `UPDATE` on `part_products (part_id, product_id)` granted in #317. They remain on the tables created before #131 and are filtered by RLS, which has no policy for them.

Each RPC called by the app is granted `EXECUTE` explicitly to the roles that call it, in the migration that defines it (`search_product_candidates` since #131). The helpers that run with the caller's privileges inside RPCs and generated columns (`fold_search_text`, `normalize_product_reference`, `search_token_coverage` in its two forms, `search_typo_match`, `localized_name`) are executable by `anon`, `authenticated` and `service_role`. `search_typo_match` calls `levenshtein_less_equal()` from the `fuzzystrmatch` extension, installed in the `extensions` schema (#452); `generate_slug`, run by the product slug trigger, by `public` (see the table below).

Functions reviewed against the Supabase security advisor (#435):

| Function | `EXECUTE` granted to | Why |
|---|---|---|
| `increment_part_view_count()`, `increment_part_like_count()`, `decrement_part_like_count()`, `handle_new_user()` | `service_role` only; revoked from `public`, `anon`, `authenticated` | Trigger functions (security definer). A trigger function's `EXECUTE` privilege is checked when the trigger is created, not when it fires, so the counters and the profile created on sign-up do not need it. |
| `fetch_part_request_counts(uuid)` | `anon`, `authenticated`, `service_role`; revoked from `public` | Called for every visitor by the public product page (open requests) and by `/api/curation/demand`. Security definer, returns aggregates only (description and count). The advisor still lists it, by design. |
| `fetch_top_search_misses(integer, integer, text)`, `fetch_pending_product_references(integer)` | `service_role` only; revoked from `public`, `anon`, `authenticated` (#440, restated in #452) | Security definer. They return visitor search text and the pending references, and sign-up is open. The app calls them with the service role, after `isCurator()` (see [SEARCH.md](./SEARCH.md)). |
| `update_category_path()`, `set_product_slug()` | `public` (so `anon` and `authenticated`), `service_role` | Trigger functions, security invoker. PostgreSQL refuses to call a trigger function outside a trigger, so the grant exposes nothing through the Data API. |
| `generate_slug(text)` | `public` (so `anon` and `authenticated`), `service_role` | Security invoker, run as the caller by the product slug trigger. Computes a slug from its argument and reads no table. |

`update_category_path()`, `generate_slug(text)` and `set_product_slug()` run with `search_path = ''` and reference every object by its schema (#435), like the other functions the migrations define in `public`.
