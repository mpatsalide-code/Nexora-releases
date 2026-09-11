alter table public.feature_flags add column if not exists environment text not null default 'sandbox' check (environment in ('sandbox','production'));
alter table public.feature_flags add column if not exists updated_by uuid references auth.users(id) on delete set null;
create unique index if not exists feature_flags_key_environment_idx on public.feature_flags (key, environment);
