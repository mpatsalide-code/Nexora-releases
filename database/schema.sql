create extension if not exists "pgcrypto";

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.favorites (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  media_id text not null,
  media_type text not null check (media_type in ('live', 'movie', 'series')),
  title text not null,
  poster_url text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(user_id, media_id)
);

create table if not exists public.watch_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  media_id text not null,
  title text not null,
  progress_seconds integer not null default 0,
  duration_seconds integer not null default 0,
  completed boolean not null default false,
  metadata jsonb not null default '{}'::jsonb,
  watched_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(user_id, media_id)
);

create table if not exists public.playlists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  source_type text not null check (source_type in ('m3u', 'xtream')),
  auto_update boolean not null default true,
  refresh_interval_minutes integer not null default 60,
  last_synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.playlist_items (
  id uuid primary key default gen_random_uuid(),
  playlist_id uuid not null references public.playlists(id) on delete cascade,
  media_id text not null,
  title text not null,
  media_type text not null check (media_type in ('live', 'movie', 'series')),
  group_title text,
  logo_url text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique(playlist_id, media_id)
);

alter table public.profiles enable row level security;
alter table public.favorites enable row level security;
alter table public.watch_history enable row level security;
alter table public.playlists enable row level security;
alter table public.playlist_items enable row level security;

create policy "Users can manage own profile"
  on public.profiles for all
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

create policy "Users can manage own favorites"
  on public.favorites for all
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users can manage own watch history"
  on public.watch_history for all
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users can manage own playlists"
  on public.playlists for all
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users can read own playlist items"
  on public.playlist_items for select
  using (
    exists (
      select 1
      from public.playlists p
      where p.id = playlist_items.playlist_id
      and p.user_id = (select auth.uid())
    )
  );

create index if not exists favorites_user_id_idx on public.favorites (user_id);
create index if not exists watch_history_user_id_idx on public.watch_history (user_id);
create index if not exists playlists_user_id_idx on public.playlists (user_id);
create index if not exists playlist_items_playlist_id_idx on public.playlist_items (playlist_id);

-- Provider credentials and playable stream URLs are device-local secrets.
-- The cloud Data API does not expose playlist records.
revoke all on public.playlists from anon, authenticated;
revoke all on public.playlist_items from anon, authenticated;
