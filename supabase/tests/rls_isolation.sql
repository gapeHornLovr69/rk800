-- Run only against a disposable local Supabase database after applying migrations.
-- This script rolls back all fixtures and must never target shared/production data.
begin;

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('11111111-1111-4111-8111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rls-a@example.com', '', now(), '{"provider":"google","providers":["google"]}', '{}', now(), now()),
  ('22222222-2222-4222-8222-222222222222', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rls-b@example.com', '', now(), '{"provider":"google","providers":["google"]}', '{}', now(), now());

set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
insert into public.profiles (user_id, full_name, date_of_birth, gender)
values ('11111111-1111-4111-8111-111111111111', 'Owner A', '2000-02-29', 'Chipkali');
insert into public.user_preferences (user_id) values ('11111111-1111-4111-8111-111111111111');

select set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', true);
insert into public.profiles (user_id, full_name, date_of_birth, gender)
values ('22222222-2222-4222-8222-222222222222', 'Owner B', '1990-01-01', 'Top');
insert into public.user_preferences (user_id) values ('22222222-2222-4222-8222-222222222222');

select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
do $$
begin
  if (select count(*) from public.profiles) <> 1 then
    raise exception 'RLS failure: user A can read another profile';
  end if;
  if exists (select 1 from public.user_preferences where user_id = '22222222-2222-4222-8222-222222222222') then
    raise exception 'RLS failure: user A can read user B preferences';
  end if;
  update public.profiles set full_name = 'Unauthorized edit' where user_id = '22222222-2222-4222-8222-222222222222';
  if found then
    raise exception 'RLS failure: user A updated user B profile';
  end if;
end;
$$;

reset role;
rollback;
