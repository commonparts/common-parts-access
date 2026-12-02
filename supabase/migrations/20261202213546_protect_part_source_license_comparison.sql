-- APPLIED to production on 2026-12-02 as version 20261202213546

-- Block concurrent writes while confirming that no untrusted result already exists.
lock table public.parts in share row exclusive mode;

do $$
begin
  if exists (select 1 from public.parts where source_license_comparison is not null) then
    raise exception 'Review existing source license comparisons before trusting the column';
  end if;
end;
$$;

create or replace function public.bind_part_source_license_comparison()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- User writes may change the license or URL. Only the server can supply
  -- the comparison, and the trigger can still clear it on a user edit.
  if current_user in ('anon', 'authenticated') then
    if (tg_op = 'INSERT' and new.source_license_comparison is not null)
      or (tg_op = 'UPDATE' and new.source_license_comparison is distinct from old.source_license_comparison)
    then
      raise exception 'The source license comparison is written by the server'
        using errcode = '42501';
    end if;
  end if;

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
