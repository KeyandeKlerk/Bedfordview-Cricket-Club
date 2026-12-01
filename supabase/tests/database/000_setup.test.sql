-- Test harness: installed once (persisted, no begin/rollback) and used by every later test.
create extension if not exists pgtap;
-- Re-runnable: the harness is reinstalled on every `supabase test db` run.
drop schema if exists tests cascade;
create schema tests;

create function tests.create_user(identifier text, email text default null)
returns uuid
language plpgsql
as $$
declare
  uid uuid := gen_random_uuid();
begin
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change
  ) values (
    '00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated',
    coalesce(email, identifier || '@test.local'), '', now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('test_identifier', identifier), now(), now(),
    '', '', '', ''
  );
  return uid;
end;
$$;

create function tests.user_id(identifier text)
returns uuid
language sql
stable
as $$
  select id from auth.users where raw_user_meta_data ->> 'test_identifier' = identifier;
$$;

create function tests.authenticate_as(identifier text, aal text default 'aal1')
returns void
language plpgsql
as $$
declare
  uid uuid := tests.user_id(identifier);
  em text;
begin
  if uid is null then
    raise exception 'tests.authenticate_as: unknown test user %', identifier;
  end if;
  select u.email into em from auth.users u where u.id = uid;
  perform set_config('request.jwt.claims', jsonb_build_object(
    'sub', uid, 'email', em, 'role', 'authenticated', 'aal', aal)::text, true);
  perform set_config('request.jwt.claim.sub', uid::text, true);
  set local role authenticated;
end;
$$;

create function tests.authenticate_as_anon()
returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object('role', 'anon')::text, true);
  perform set_config('request.jwt.claim.sub', '', true);
  set local role anon;
end;
$$;

create function tests.authenticate_as_service_role()
returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object('role', 'service_role')::text, true);
  perform set_config('request.jwt.claim.sub', '', true);
  set local role service_role;
end;
$$;

create function tests.clear_authentication()
returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  reset role;
end;
$$;

create function tests.set_client_ip(ip text)
returns void
language plpgsql
as $$
begin
  perform set_config('request.headers', jsonb_build_object('x-client-ip', ip)::text, true);
end;
$$;

create function tests.expect_error(sql text, code text)
returns text
language sql
as $$
  select throws_ok(sql, 'P0001', code);
$$;

-- Names of private functions anon may execute; tasks append to this list.
create function tests.anon_private_allowlist()
returns text[]
language sql
immutable
as $$
  select array['club_writable','feature_enabled','assert_writable']::text[];
$$;

-- Test roles must be able to call the helpers.
grant usage on schema tests to anon, authenticated, service_role;
grant execute on all functions in schema tests to anon, authenticated, service_role;

select plan(1);
select ok(true, 'test helpers installed');
select * from finish();
