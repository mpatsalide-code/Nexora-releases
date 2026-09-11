create table if not exists public.manual_premium_entitlements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  plan_id text not null check (plan_id in ('premium_weekly','premium_monthly','premium_annual')),
  starts_at timestamptz not null default now(),
  expires_at timestamptz,
  status text not null default 'active' check (status in ('active','revoked')),
  reason text not null check (char_length(reason) between 1 and 500),
  granted_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);
create index if not exists manual_entitlements_user_idx on public.manual_premium_entitlements (user_id, created_at desc);
alter table public.manual_premium_entitlements enable row level security;
revoke all on public.manual_premium_entitlements from anon, authenticated;
grant select on public.manual_premium_entitlements to authenticated;
create policy "Users can read own manual entitlement" on public.manual_premium_entitlements for select to authenticated using ((select auth.uid()) = user_id and status = 'active');
