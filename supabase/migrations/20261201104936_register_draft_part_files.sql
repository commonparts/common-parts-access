-- Register draft files and their gallery together while holding the part lock.
--
-- APPLIED to production on 2026-12-01 as version 20261201104936.
create function public.register_draft_part_files(
  p_part_id uuid,
  p_expected_gallery jsonb,
  p_images text[],
  p_files jsonb,
  p_only_empty_gallery boolean
)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  draft record;
  totals record;
begin
  select thumbnail_url, images, origin_type into draft
  from public.parts
  where id = p_part_id and user_id = (select auth.uid()) and status = 'draft'
  for update;

  -- The gallery was assembled from a snapshot before taking the lock.
  if not found or p_expected_gallery is distinct from
      jsonb_build_object('thumbnail_url', draft.thumbnail_url, 'images', draft.images) then
    return false;
  end if;

  if p_only_empty_gallery and exists (
    select 1 from public.part_files where part_id = p_part_id and file_category = 'image'
  ) then
    return false;
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(p_files) as incoming(upload_path text)
    left join public.part_files as registered
      on registered.part_id = p_part_id and registered.upload_path = incoming.upload_path
    group by incoming.upload_path
    having count(*) > 1 or count(registered.id) > 0
  ) then
    return false;
  end if;

  -- Recheck the shared file limits under the lock, including model-only uploads.
  select count(*) filter (where file_category = 'model') as models,
    count(*) filter (where file_category = 'image') as photos,
    sum(file_size) as bytes
  into totals
  from (
    select file_category, file_size from public.part_files where part_id = p_part_id
    union all
    select file_category, file_size
    from jsonb_to_recordset(p_files) as incoming(file_category text, file_size bigint)
  ) as files;

  if totals.models > 10 or totals.photos > 10 or totals.bytes > 314572800
    or (draft.origin_type = 'curated' and p_files @> '[{"file_category":"model"}]') then
    return false;
  end if;

  insert into public.part_files (part_id, filename, original_filename, file_type, file_size, file_category, upload_path)
  select p_part_id, filename, original_filename, file_type, file_size, file_category, upload_path
  from jsonb_populate_recordset(null::public.part_files, p_files);

  if p_files @> '[{"file_category":"image"}]' then
    update public.parts set images = p_images, thumbnail_url = p_images[1] where id = p_part_id;
  end if;

  return true;
end;
$$;

revoke all on function public.register_draft_part_files(uuid, jsonb, text[], jsonb, boolean) from public, anon;
grant execute on function public.register_draft_part_files(uuid, jsonb, text[], jsonb, boolean) to authenticated;
