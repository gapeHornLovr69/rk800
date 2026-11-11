begin;

create extension if not exists pgcrypto with schema extensions;

create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null check (char_length(btrim(full_name)) between 1 and 120),
  date_of_birth date not null check (date_of_birth <= current_date),
  gender text not null check (gender in ('Top', 'Bottom', 'Gay', 'Walmart Bag', 'Chipkali', 'Attack Helicopter')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.require_verified_google_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_confirmed_at timestamptz;
  v_app_metadata jsonb;
begin
  if (select auth.uid()) is distinct from new.user_id then
    raise exception 'profile owner mismatch' using errcode = '42501';
  end if;
  select u.email_confirmed_at, u.raw_app_meta_data
    into v_confirmed_at, v_app_metadata
    from auth.users u where u.id = new.user_id;
  if v_confirmed_at is null or not (
    v_app_metadata ->> 'provider' = 'google'
    or coalesce(v_app_metadata -> 'providers', '[]'::jsonb) ? 'google'
  ) then
    raise exception 'verified Google identity required' using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function public.require_verified_google_profile() from public, anon, authenticated;
create trigger profiles_require_verified_google
before insert or update on public.profiles
for each row execute function public.require_verified_google_profile();

create table public.user_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  language text not null default 'en' check (char_length(language) between 2 and 32),
  voice_response_enabled boolean not null default true,
  voice_id text not null default 'default' check (char_length(voice_id) between 1 and 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.assistant_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  assistant_name text not null default 'Cicada' check (assistant_name in ('Cicada', 'Snake', 'Chipkali', 'custom')),
  custom_assistant_name text check (custom_assistant_name is null or char_length(btrim(custom_assistant_name)) between 1 and 64),
  pronunciation_metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(pronunciation_metadata) = 'object'),
  activation_method text not null default 'notification_shade' check (activation_method in ('voice_name', 'power_button', 'notification_shade')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint assistant_custom_name_consistency check (
    (assistant_name = 'custom' and custom_assistant_name is not null)
    or (assistant_name <> 'custom' and custom_assistant_name is null)
  )
);

-- Deliberately metadata-only: no transcripts, prompts, message bodies, or gallery data.
create table public.assistant_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  operation_id uuid not null,
  action_type text not null check (action_type in (
    'open_app', 'open_instagram', 'call_contact', 'set_alarm', 'open_gallery',
    'find_photos', 'instagram_next_reel', 'instagram_previous_reel',
    'share_current_reel', 'navigate_back', 'navigate_home'
  )),
  outcome text not null check (outcome in ('proposed', 'confirmed', 'cancelled', 'succeeded', 'failed', 'rejected')),
  created_at timestamptz not null default now(),
  unique (user_id, operation_id)
);

-- Metadata-only command telemetry. In particular, never add transcript/prompt/result text here.
create table public.command_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  request_id uuid not null,
  action_type text check (action_type is null or action_type in (
    'open_app', 'open_instagram', 'call_contact', 'set_alarm', 'open_gallery',
    'find_photos', 'instagram_next_reel', 'instagram_previous_reel',
    'share_current_reel', 'navigate_back', 'navigate_home'
  )),
  feature text not null check (feature in ('assistant', 'gallery', 'instagram', 'navigation', 'telephony', 'alarm')),
  outcome text not null check (outcome in ('interpreted', 'succeeded', 'failed', 'rejected', 'rate_limited')),
  error_category text check (error_category is null or error_category in ('provider', 'validation', 'authorization', 'internal')),
  provider_calls smallint not null default 0 check (provider_calls between 0 and 1),
  created_at timestamptz not null default now(),
  unique (user_id, request_id)
);
create index command_logs_created_at_idx on public.command_logs (created_at desc);
create index command_logs_user_created_at_idx on public.command_logs (user_id, created_at desc);

-- Non-secret, non-personal application settings only. Secrets belong in service-only encrypted rows.
create table public.app_settings (
  setting_key text primary key check (setting_key ~ '^[a-z][a-z0-9_]{0,63}$'),
  setting_value jsonb not null check (jsonb_typeof(setting_value) in ('object', 'array', 'string', 'number', 'boolean', 'null')),
  updated_at timestamptz not null default now()
);

create table public.admin_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('admin')),
  granted_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

-- Minimal append-only audit: no subject identifiers, request bodies, keys, or free-form metadata.
create table public.admin_audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references auth.users(id) on delete set null,
  action_category text not null check (action_category in (
    'users_listed', 'analytics_viewed', 'groq_key_tested',
    'groq_key_replaced', 'groq_model_selected', 'admin_role_granted', 'account_deleted'
  )),
  outcome text not null check (outcome in ('succeeded', 'failed', 'rejected')),
  created_at timestamptz not null default now()
);
create index admin_audit_logs_created_at_idx on public.admin_audit_logs (created_at desc);

-- AES-GCM ciphertext only. This table is inaccessible to browser roles.
create table public.groq_credentials (
  singleton boolean primary key default true check (singleton),
  ciphertext bytea not null,
  nonce bytea not null check (octet_length(nonce) = 12),
  key_version smallint not null default 1 check (key_version = 1),
  status text not null check (status in ('valid', 'invalid')),
  last_tested_at timestamptz not null,
  updated_at timestamptz not null default now()
);

-- Each trusted configuration write and its audit event commit or roll back together.
create or replace function public.promote_groq_credential(
  p_ciphertext bytea,
  p_nonce bytea,
  p_tested_at timestamptz,
  p_actor_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_ciphertext is null or p_nonce is null or octet_length(p_nonce) <> 12
     or p_tested_at is null or p_actor_id is null then
    raise exception 'invalid Groq credential promotion';
  end if;
  insert into public.groq_credentials (singleton, ciphertext, nonce, key_version, status, last_tested_at, updated_at)
  values (true, p_ciphertext, p_nonce, 1, 'valid', p_tested_at, p_tested_at)
  on conflict (singleton) do update set
    ciphertext = excluded.ciphertext,
    nonce = excluded.nonce,
    key_version = excluded.key_version,
    status = excluded.status,
    last_tested_at = excluded.last_tested_at,
    updated_at = excluded.updated_at;
  insert into public.admin_audit_logs (actor_id, action_category, outcome)
  values (p_actor_id, 'groq_key_replaced', 'succeeded');
end;
$$;
revoke all on function public.promote_groq_credential(bytea, bytea, timestamptz, uuid) from public, anon, authenticated;
grant execute on function public.promote_groq_credential(bytea, bytea, timestamptz, uuid) to service_role;

create or replace function public.select_groq_model(p_model text, p_actor_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_model is null or char_length(p_model) not between 1 and 160 or p_actor_id is null then
    raise exception 'invalid Groq model selection';
  end if;
  insert into public.app_settings (setting_key, setting_value, updated_at)
  values ('groq_model', pg_catalog.to_jsonb(p_model), now())
  on conflict (setting_key) do update set setting_value = excluded.setting_value, updated_at = excluded.updated_at;
  insert into public.admin_audit_logs (actor_id, action_category, outcome)
  values (p_actor_id, 'groq_model_selected', 'succeeded');
end;
$$;
revoke all on function public.select_groq_model(text, uuid) from public, anon, authenticated;
grant execute on function public.select_groq_model(text, uuid) to service_role;

-- Per-user fixed-window rate state is only operated through a service-role RPC.
create table public.command_rate_limits (
  user_id uuid primary key references auth.users(id) on delete cascade,
  window_started_at timestamptz not null,
  request_count integer not null check (request_count >= 0)
);

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.admin_roles r
    where r.user_id = (select auth.uid()) and r.role = 'admin'
  );
$$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated;

create or replace function public.consume_command_rate_limit(
  p_user_id uuid,
  p_window_seconds integer,
  p_max_requests integer
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_started_at timestamptz;
  v_count integer;
begin
  if p_user_id is null or p_window_seconds < 1 or p_window_seconds > 3600
     or p_max_requests < 1 or p_max_requests > 100 then
    raise exception 'invalid rate limit parameters';
  end if;
  insert into public.command_rate_limits (user_id, window_started_at, request_count)
  values (p_user_id, now(), 1)
  on conflict (user_id) do update set
    window_started_at = case
      when public.command_rate_limits.window_started_at <= now() - make_interval(secs => p_window_seconds) then now()
      else public.command_rate_limits.window_started_at end,
    request_count = case
      when public.command_rate_limits.window_started_at <= now() - make_interval(secs => p_window_seconds) then 1
      else public.command_rate_limits.request_count + 1 end
  returning window_started_at, request_count into v_started_at, v_count;
  return v_started_at > now() - make_interval(secs => p_window_seconds) and v_count <= p_max_requests;
end;
$$;
revoke all on function public.consume_command_rate_limit(uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_command_rate_limit(uuid, integer, integer) to service_role;

create or replace function public.admin_analytics_snapshot()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with windowed as (
    select * from public.command_logs where created_at >= now() - interval '30 days'
  ),
  feature_counts as (
    select coalesce(jsonb_object_agg(feature, n), '{}'::jsonb) as data
    from (select feature, count(*)::bigint as n from windowed group by feature) f
  ),
  outcome_counts as (
    select count(*) filter (where outcome = 'interpreted')::bigint as interpreted,
           count(*) filter (where outcome = 'succeeded')::bigint as succeeded,
           count(*) filter (where outcome = 'failed')::bigint as failed,
           count(*) filter (where outcome = 'rejected')::bigint as rejected,
           count(*) filter (where outcome = 'rate_limited')::bigint as rate_limited,
           coalesce(sum(provider_calls), 0)::bigint as provider_calls
    from windowed
  )
  select jsonb_build_object(
    'total_users', (select count(*)::bigint from public.profiles),
    'active_users_30d', (select count(distinct user_id)::bigint from windowed),
    'registrations_30d', (select count(*)::bigint from public.profiles where created_at >= now() - interval '30 days'),
    'command_count_30d', (select count(*)::bigint from windowed),
    'feature_usage_30d', (select data from feature_counts),
    'outcomes_30d', (select to_jsonb(o) from outcome_counts o)
  );
$$;
revoke all on function public.admin_analytics_snapshot() from public, anon, authenticated;
grant execute on function public.admin_analytics_snapshot() to service_role;

create or replace function public.record_deletion_audit()
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.admin_audit_logs (actor_id, action_category, outcome)
  values (null, 'account_deleted', 'succeeded');
$$;
revoke all on function public.record_deletion_audit() from public, anon, authenticated;
grant execute on function public.record_deletion_audit() to service_role;

-- RLS: users see and change only their own private data. No admin bypass on private tables.
alter table public.profiles enable row level security;
alter table public.user_preferences enable row level security;
alter table public.assistant_settings enable row level security;
alter table public.assistant_history enable row level security;
alter table public.command_logs enable row level security;
alter table public.app_settings enable row level security;
alter table public.admin_roles enable row level security;
alter table public.admin_audit_logs enable row level security;
alter table public.groq_credentials enable row level security;
alter table public.command_rate_limits enable row level security;

create policy profiles_owner_select on public.profiles for select to authenticated using ((select auth.uid()) = user_id);
create policy profiles_owner_insert on public.profiles for insert to authenticated with check ((select auth.uid()) = user_id);
create policy profiles_owner_update on public.profiles for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy preferences_owner_all on public.user_preferences for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy assistant_settings_owner_all on public.assistant_settings for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy assistant_history_owner_select on public.assistant_history for select to authenticated using ((select auth.uid()) = user_id);
create policy command_logs_owner_select on public.command_logs for select to authenticated using ((select auth.uid()) = user_id);
create policy admin_roles_owner_select on public.admin_roles for select to authenticated using ((select auth.uid()) = user_id);
-- All writes to command/history, app settings, audit, secrets, and rate state use trusted service-role functions.

revoke all on public.profiles, public.user_preferences, public.assistant_settings,
  public.assistant_history, public.command_logs, public.app_settings, public.admin_roles,
  public.admin_audit_logs, public.groq_credentials,
  public.command_rate_limits from anon, authenticated;

grant select on public.profiles, public.user_preferences, public.assistant_settings,
  public.assistant_history, public.command_logs to authenticated;
grant insert (user_id, full_name, date_of_birth, gender) on public.profiles to authenticated;
grant update (full_name, date_of_birth, gender, updated_at) on public.profiles to authenticated;
grant insert (user_id, language, voice_response_enabled, voice_id) on public.user_preferences to authenticated;
grant update (language, voice_response_enabled, voice_id, updated_at) on public.user_preferences to authenticated;
grant insert (user_id, assistant_name, custom_assistant_name, pronunciation_metadata, activation_method) on public.assistant_settings to authenticated;
grant update (assistant_name, custom_assistant_name, pronunciation_metadata, activation_method, updated_at) on public.assistant_settings to authenticated;

-- Explicitly remove default broad privileges from browser roles.
revoke all on public.app_settings, public.admin_audit_logs, public.groq_credentials,
  public.command_rate_limits from anon, authenticated;
grant select, insert, update, delete on public.profiles, public.user_preferences, public.assistant_settings to service_role;
grant select, insert, update, delete on public.assistant_history, public.command_logs,
  public.app_settings, public.admin_roles, public.groq_credentials,
  public.command_rate_limits to service_role;
grant select, insert on public.admin_audit_logs to service_role;
revoke update, delete, truncate on public.admin_audit_logs from service_role;
grant usage, select on sequence public.admin_audit_logs_id_seq to service_role;

commit;
