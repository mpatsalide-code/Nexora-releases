-- Nexora release/download metadata.
--
-- Release rows are server-managed. The public read path is the
-- security-invoker view below, which exposes only safe website fields.
-- QA artifacts remain private until an explicit public-release decision.

create table if not exists public.nexora_releases (
  id uuid primary key default gen_random_uuid(),
  version text not null check (char_length(version) between 1 and 40),
  platform text not null check (platform in ('macos', 'windows')),
  architecture text not null check (architecture in ('arm64', 'x64')),
  channel text not null default 'qa' check (channel in ('qa', 'stable', 'beta')),
  status text not null default 'blocked' check (status in ('available', 'blocked', 'deprecated')),
  file_name text check (file_name is null or char_length(file_name) between 1 and 255),
  storage_path text check (storage_path is null or char_length(storage_path) between 1 and 500),
  download_url text check (download_url is null or char_length(download_url) <= 2000),
  file_size_bytes bigint check (file_size_bytes is null or file_size_bytes >= 0),
  sha256 text check (sha256 is null or sha256 ~ '^[0-9a-fA-F]{64}$'),
  release_notes text check (release_notes is null or char_length(release_notes) <= 10000),
  minimum_os_version text check (
    minimum_os_version is null or char_length(minimum_os_version) <= 80
  ),
  is_public boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint nexora_releases_available_artifact_check check (
    status <> 'available'
    or (
      file_name is not null
      and file_size_bytes is not null
      and sha256 is not null
    )
  ),
  constraint nexora_releases_public_status_check check (
    is_public = false or status = 'available'
  )
);

create unique index if not exists nexora_releases_unique_asset_idx
  on public.nexora_releases (
    version,
    platform,
    architecture,
    channel,
    coalesce(file_name, '')
  );

create index if not exists nexora_releases_public_lookup_idx
  on public.nexora_releases (platform, architecture, channel, version desc)
  where is_public or status = 'blocked';

alter table public.nexora_releases enable row level security;

drop policy if exists "Public release metadata is readable" on public.nexora_releases;
create policy "Public release metadata is readable"
  on public.nexora_releases
  for select
  to anon, authenticated
  using (
    is_public
    or (
      status = 'blocked'
      and is_public = false
      and download_url is null
    )
  );

-- Client roles never write release metadata. The protected service role is
-- used by the release workflow/server-side admin tooling.
revoke all on public.nexora_releases from anon, authenticated;
grant select (
  version,
  platform,
  architecture,
  channel,
  status,
  file_name,
  download_url,
  file_size_bytes,
  release_notes,
  minimum_os_version,
  is_public,
  created_at,
  updated_at
) on public.nexora_releases to anon, authenticated;
grant select, insert, update, delete on public.nexora_releases to service_role;

drop view if exists public.public_nexora_downloads;
create view public.public_nexora_downloads
  with (security_invoker = true)
as
select
  version,
  platform,
  architecture,
  channel,
  status,
  is_public,
  file_name,
  file_size_bytes,
  release_notes,
  minimum_os_version,
  download_url,
  created_at,
  updated_at
from public.nexora_releases
where
  is_public
  or (
    status = 'blocked'
    and is_public = false
    and download_url is null
  );

grant select on public.public_nexora_downloads to anon, authenticated;

comment on table public.nexora_releases is
  'Server-managed Nexora release metadata. Storage paths, hashes, and QA rows are not exposed through the public view.';
comment on view public.public_nexora_downloads is
  'Safe website-facing release metadata. QA/private available rows stay hidden; blocked rows are visible without download links.';
