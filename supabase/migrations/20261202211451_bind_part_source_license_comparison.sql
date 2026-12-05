-- APPLIED to production on 2026-12-02 as version 20261202211451

alter table public.parts add column source_license_comparison jsonb;

create function public.bind_part_source_license_comparison()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.source_license_comparison is not null and (
    new.source_url is null or new.license_id is null
    or new.source_license_comparison->>'url' is distinct from new.source_url
    or new.source_license_comparison->>'selected' is distinct from new.license_id::text
  ) then
    new.source_license_comparison := null;
  end if;
  return new;
end;
$$;

revoke execute on function public.bind_part_source_license_comparison() from public, anon, authenticated;

create trigger bind_part_source_license_comparison
before insert or update of source_url, license_id, source_license_comparison on public.parts
for each row execute function public.bind_part_source_license_comparison();
