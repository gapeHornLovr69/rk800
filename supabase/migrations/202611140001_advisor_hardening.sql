begin;

-- Browser roles have no access to service-only configuration, rate, credential, or audit rows.
create policy admin_audit_logs_browser_deny on public.admin_audit_logs
  for all to anon, authenticated using (false) with check (false);
create policy app_settings_browser_deny on public.app_settings
  for all to anon, authenticated using (false) with check (false);
create policy command_rate_limits_browser_deny on public.command_rate_limits
  for all to anon, authenticated using (false) with check (false);
create policy groq_credentials_browser_deny on public.groq_credentials
  for all to anon, authenticated using (false) with check (false);

-- This RPC only checks the caller's own row; it does not need SECURITY DEFINER.
create or replace function public.is_admin()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select exists (
    select 1 from public.admin_roles r
    where r.user_id = (select auth.uid()) and r.role = 'admin'
  );
$$;
revoke all on function public.is_admin() from public, anon, authenticated;
grant execute on function public.is_admin() to authenticated;

-- Cover user-deletion FK actions for these low-volume audit/role tables.
create index admin_audit_logs_actor_id_idx on public.admin_audit_logs (actor_id);
create index admin_roles_granted_by_idx on public.admin_roles (granted_by);

commit;
