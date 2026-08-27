-- Align the local migration history with the deployed Stripe subscription
-- lifecycle path.  These columns and tables are server-managed only; browser
-- roles remain read-only for subscriptions and have no access to receipts.

alter table if exists public.subscriptions
  add column if not exists last_stripe_event_created bigint not null default 0;

alter table if exists public.subscriptions
  add column if not exists last_stripe_event_id text;

create table if not exists public.stripe_webhook_events (
  event_id text primary key,
  event_type text not null,
  event_created bigint not null,
  livemode boolean not null,
  processed_at timestamptz not null default now()
);

alter table public.stripe_webhook_events enable row level security;
revoke all on public.stripe_webhook_events from anon, authenticated;

comment on table public.stripe_webhook_events is
  'Server-only Stripe webhook event receipts used for idempotency. No browser policies.';

create or replace function public.process_stripe_subscription_event(
  p_event_id text,
  p_event_type text,
  p_event_created bigint,
  p_livemode boolean,
  p_user_id uuid,
  p_status text,
  p_price_id text,
  p_product_id text,
  p_environment text,
  p_stripe_customer_id text,
  p_stripe_subscription_id text,
  p_current_period_start timestamptz,
  p_current_period_end timestamptz,
  p_cancel_at_period_end boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_existing_created bigint;
  v_result text;
begin
  if exists (
    select 1
      from public.stripe_webhook_events
     where event_id = p_event_id
  ) then
    return jsonb_build_object('result', 'duplicate');
  end if;

  select last_stripe_event_created
    into v_existing_created
    from public.subscriptions
   where environment = p_environment
     and stripe_subscription_id = p_stripe_subscription_id;

  if v_existing_created is null or p_event_created >= v_existing_created then
    insert into public.subscriptions (
      user_id,
      status,
      price_id,
      product_id,
      environment,
      stripe_customer_id,
      stripe_subscription_id,
      current_period_start,
      current_period_end,
      cancel_at_period_end,
      last_stripe_event_created,
      last_stripe_event_id,
      updated_at
    ) values (
      p_user_id,
      p_status,
      p_price_id,
      p_product_id,
      p_environment,
      p_stripe_customer_id,
      p_stripe_subscription_id,
      p_current_period_start,
      p_current_period_end,
      p_cancel_at_period_end,
      p_event_created,
      p_event_id,
      now()
    )
    on conflict (environment, stripe_subscription_id) do update set
      user_id = excluded.user_id,
      status = excluded.status,
      price_id = excluded.price_id,
      product_id = excluded.product_id,
      stripe_customer_id = excluded.stripe_customer_id,
      current_period_start = excluded.current_period_start,
      current_period_end = excluded.current_period_end,
      cancel_at_period_end = excluded.cancel_at_period_end,
      last_stripe_event_created = excluded.last_stripe_event_created,
      last_stripe_event_id = excluded.last_stripe_event_id,
      updated_at = now()
    where excluded.last_stripe_event_created >= public.subscriptions.last_stripe_event_created;

    v_result := 'processed';
  else
    v_result := 'stale_ignored';
  end if;

  insert into public.stripe_webhook_events (
    event_id,
    event_type,
    event_created,
    livemode
  ) values (
    p_event_id,
    p_event_type,
    p_event_created,
    p_livemode
  );

  insert into public.admin_audit_log (
    action,
    target_type,
    target_id,
    metadata
  ) values (
    'stripe.' || p_event_type,
    'subscription',
    p_stripe_subscription_id,
    jsonb_build_object(
      'stripe_event_id', p_event_id,
      'environment', p_environment,
      'user_id', p_user_id,
      'result', v_result
    )
  );

  return jsonb_build_object('result', v_result);
exception
  when unique_violation then
    return jsonb_build_object('result', 'duplicate');
end;
$function$;

revoke all on function public.process_stripe_subscription_event(
  text,
  text,
  bigint,
  boolean,
  uuid,
  text,
  text,
  text,
  text,
  text,
  text,
  timestamptz,
  timestamptz,
  boolean
) from public, anon, authenticated;

grant execute on function public.process_stripe_subscription_event(
  text,
  text,
  bigint,
  boolean,
  uuid,
  text,
  text,
  text,
  text,
  text,
  text,
  timestamptz,
  timestamptz,
  boolean
) to service_role;
