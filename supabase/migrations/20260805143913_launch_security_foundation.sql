-- Nexora launch security foundation.
-- Apply only after linking the CLI to the production project and taking a backup.

create table if not exists public.admin_memberships (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'admin', 'support')),
  active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.app_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  installation_id uuid not null,
  display_name text,
  platform text not null,
  app_version text not null,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  revoked_at timestamptz,
  unique (user_id, installation_id)
);

create table if not exists public.app_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  device_id uuid references public.app_devices(id) on delete set null,
  event_name text not null check (
    event_name in ('app_launch', 'sign_in', 'sign_out', 'playback_started', 'playback_error')
  ),
  platform text not null,
  app_version text not null,
  properties jsonb not null default '{}'::jsonb check (
    not (properties ?| array[
      'stream_url', 'playlist_url', 'source_url', 'xtream_host',
      'xtream_username', 'xtream_password', 'password',
      'access_token', 'refresh_token'
    ])
  ),
  occurred_at timestamptz not null default now()
);

create table if not exists public.admin_audit_log (
  id bigint generated always as identity primary key,
  actor_user_id uuid references auth.users(id) on delete set null,
  action text not null,
  target_type text not null,
  target_id text,
  request_id uuid not null default gen_random_uuid(),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.security_events (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users(id) on delete set null,
  event_type text not null,
  severity text not null check (severity in ('info', 'warning', 'critical')),
  request_id uuid default gen_random_uuid(),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists admin_memberships_active_idx
  on public.admin_memberships (user_id) where active;
create index if not exists app_devices_user_id_idx
  on public.app_devices (user_id, last_seen_at desc);
create index if not exists app_events_user_id_occurred_at_idx
  on public.app_events (user_id, occurred_at desc);
create index if not exists admin_audit_log_created_at_idx
  on public.admin_audit_log (created_at desc);
create index if not exists security_events_created_at_idx
  on public.security_events (created_at desc);

alter table public.admin_memberships enable row level security;
alter table public.app_devices enable row level security;
alter table public.app_events enable row level security;
alter table public.admin_audit_log enable row level security;
alter table public.security_events enable row level security;

drop policy if exists "Users can read own admin membership" on public.admin_memberships;
create policy "Users can read own admin membership"
  on public.admin_memberships for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can read own devices" on public.app_devices;
create policy "Users can read own devices"
  on public.app_devices for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can register own devices" on public.app_devices;
create policy "Users can register own devices"
  on public.app_devices for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update own devices" on public.app_devices;
create policy "Users can update own devices"
  on public.app_devices for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can read own app events" on public.app_events;
create policy "Users can read own app events"
  on public.app_events for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can create own app events" on public.app_events;
create policy "Users can create own app events"
  on public.app_events for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and (
      device_id is null
      or exists (
        select 1
        from public.app_devices
        where app_devices.id = app_events.device_id
          and app_devices.user_id = (select auth.uid())
          and app_devices.revoked_at is null
      )
    )
  );

-- Membership writes and all audit/security event access are server-only.
revoke all on public.admin_memberships from anon, authenticated;
grant select on public.admin_memberships to authenticated;
revoke all on public.admin_audit_log from anon, authenticated;
revoke all on public.security_events from anon, authenticated;

revoke all on public.app_devices from anon, authenticated;
grant select, insert, update on public.app_devices to authenticated;
revoke all on public.app_events from anon, authenticated;
grant select, insert on public.app_events to authenticated;
grant usage, select on sequence public.app_events_id_seq to authenticated;

-- IPTV provider credentials and stream URLs stay on-device. Disable Data API access
-- to legacy cloud playlist tables and erase legacy cloud copies. This is why a
-- verified backup is required before applying this migration.
revoke all on public.playlists from anon, authenticated;
revoke all on public.playlist_items from anon, authenticated;

alter table public.favorites drop column if exists stream_url;
alter table public.watch_history drop column if exists stream_url;
alter table public.playlists drop column if exists source_url;
alter table public.playlists drop column if exists xtream_host;
alter table public.playlists drop column if exists xtream_username;
alter table public.playlists drop column if exists xtream_password;
alter table public.playlist_items drop column if exists stream_url;

drop policy if exists "Users can manage own profile" on public.profiles;
create policy "Users can manage own profile"
  on public.profiles for all to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

drop policy if exists "Users can manage own favorites" on public.favorites;
create policy "Users can manage own favorites"
  on public.favorites for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can manage own watch history" on public.watch_history;
create policy "Users can manage own watch history"
  on public.watch_history for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create index if not exists favorites_user_id_idx on public.favorites (user_id);
create index if not exists watch_history_user_id_idx on public.watch_history (user_id);

comment on table public.admin_memberships is
  'Server-managed roles. Never authorize admin access from client metadata or local storage.';
comment on table public.app_events is
  'Consent-gated telemetry. Stream URLs, credentials, tokens, and passwords are forbidden.';
comment on table public.admin_audit_log is
  'Immutable application-level log written and read only by trusted server functions.';
