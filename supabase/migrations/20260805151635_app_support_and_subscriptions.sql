create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null check (
    status in ('incomplete', 'incomplete_expired', 'trialing', 'active', 'past_due', 'canceled', 'unpaid', 'paused')
  ),
  price_id text,
  product_id text,
  environment text not null check (environment in ('sandbox', 'live')),
  stripe_customer_id text,
  stripe_subscription_id text,
  current_period_start timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (environment, stripe_subscription_id)
);

create table if not exists public.bug_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  description text not null check (char_length(description) between 1 and 2000),
  app_version text not null default '' check (char_length(app_version) <= 80),
  platform text not null default '' check (char_length(platform) <= 80),
  device_info jsonb not null default '{}'::jsonb check (
    not (device_info ?| array[
      'deviceId', 'userAgent', 'streamUrl', 'stream_url', 'playlistUrl',
      'playlist_url', 'password', 'accessToken', 'access_token',
      'refreshToken', 'refresh_token'
    ])
  ),
  status text not null default 'open' check (status in ('open', 'in_progress', 'resolved', 'closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists subscriptions_user_created_at_idx
  on public.subscriptions (user_id, created_at desc);
create index if not exists subscriptions_stripe_customer_id_idx
  on public.subscriptions (stripe_customer_id);
create index if not exists bug_reports_user_created_at_idx
  on public.bug_reports (user_id, created_at desc);

alter table public.subscriptions enable row level security;
alter table public.bug_reports enable row level security;

create policy "Users can read own subscriptions"
  on public.subscriptions for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can submit own bug reports"
  on public.bug_reports for insert to authenticated
  with check ((select auth.uid()) = user_id and status = 'open');

revoke all on public.subscriptions from anon, authenticated;
grant select on public.subscriptions to authenticated;
revoke all on public.bug_reports from anon, authenticated;
grant insert on public.bug_reports to authenticated;

comment on table public.subscriptions is
  'Stripe entitlement state written by trusted payment webhooks and readable by the owning user.';
comment on table public.bug_reports is
  'Authenticated support reports with privacy-bounded diagnostic metadata.';
