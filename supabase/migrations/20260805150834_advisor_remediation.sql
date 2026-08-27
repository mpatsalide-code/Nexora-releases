-- Make the server-only intent explicit while keeping Data API roles blocked.
create policy "No client access to admin audit logs"
  on public.admin_audit_log for all
  to anon, authenticated
  using (false)
  with check (false);

create policy "No client access to security events"
  on public.security_events for all
  to anon, authenticated
  using (false)
  with check (false);

create index if not exists admin_audit_log_actor_user_id_idx
  on public.admin_audit_log (actor_user_id);
create index if not exists admin_memberships_created_by_idx
  on public.admin_memberships (created_by);
create index if not exists app_events_device_id_idx
  on public.app_events (device_id);
create index if not exists security_events_user_id_idx
  on public.security_events (user_id);
