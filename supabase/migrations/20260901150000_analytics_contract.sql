-- Expand the consent-gated analytics contract without changing security/audit/billing tables.
alter table public.app_events drop constraint if exists app_events_event_name_check;
alter table public.app_events add constraint app_events_event_name_check check (
  event_name in ('app_launch','sign_in','sign_out','screen_viewed','search_performed',
    'playback_started','playback_completed','playback_error','premium_viewed',
    'premium_checkout_started','premium_entitlement_detected')
);
alter table public.app_events drop constraint if exists app_events_properties_check;
alter table public.app_events add constraint app_events_properties_check check (
  not (properties ?| array['stream_url','playlist_url','source_url','xtream_host','xtream_username','xtream_password','password','access_token','refresh_token','email','query','message','stack'])
);
create index if not exists app_events_event_name_occurred_at_idx on public.app_events (event_name, occurred_at desc);
