-- Test harness: installed once (persisted, no begin/rollback) and used by every later test.
--
-- Persona convention (use consistently in later tasks):
--   tests.make_persona(kind)            idempotent per transaction; user identifier = kind;
--                                       kinds: scorer, coach, shop, admin, admin_without_mfa
--                                       (admin_without_mfa holds the admin role but authenticates aal1).
--   tests.authenticate_as_persona(kind) authenticates with the persona's default aal:
--                                       aal2 for admin and shop, aal1 for everything else.
--   tests.authenticate_as(id, aal)      generic form; aal defaults to 'aal1' (override explicitly).
--   tests.player_id(identifier)         id of the players row a persona created (persisted in tests.player_ids);
--                                       'player' / 'other_player' = the persona's own claimed player (Pat Player /
--                                       Olive Other); 'junior' = the UNCLAIMED junior (Sam Smith, is_junior) that
--                                       persona 'guardian' guards (relationship 'parent').
--                                       Kinds player, other_player, guardian create auth users with NO user_roles.
-- tests.user_id / tests.user_email are SECURITY DEFINER so persona switches work from any current role.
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
security definer
set search_path = ''
as $$
  select id from auth.users where raw_user_meta_data ->> 'test_identifier' = identifier;
$$;

create table tests.player_ids (identifier text primary key, player_id uuid not null);
grant select on tests.player_ids to anon, authenticated, service_role;

create function tests.player_id(identifier text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select player_id from tests.player_ids where tests.player_ids.identifier = player_id.identifier;
$$;

create function tests.user_email(uid uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select email::text from auth.users where id = uid;
$$;

create function tests.authenticate_as(identifier text, aal text default 'aal1')
returns void
language plpgsql
as $$
declare
  uid uuid := tests.user_id(identifier);
  em text := tests.user_email(tests.user_id(identifier));
begin
  if uid is null then
    raise exception 'tests.authenticate_as: unknown test user %', identifier;
  end if;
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
  select array['club_writable','feature_enabled','assert_writable','has_capability','public_players_rows','is_legal_delivery','counts_as_ball_faced','is_bowler_wicket','is_team_wicket','bowler_runs','breaks_maiden','public_match_players_rows']::text[];
$$;

create function tests.make_persona(kind text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := tests.user_id(kind);
  pid uuid;
begin
  if kind not in ('scorer','coach','shop','admin','admin_without_mfa','player','other_player','guardian') then
    raise exception 'tests.make_persona: unknown persona %', kind;
  end if;
  if uid is not null then
    return uid;
  end if;
  uid := tests.create_user(kind);
  if kind in ('player','other_player') then
    insert into public.players (user_id, first_name, last_name)
    values (uid, case kind when 'player' then 'Pat' else 'Olive' end, case kind when 'player' then 'Player' else 'Other' end)
    returning id into pid;
    insert into tests.player_ids values (kind, pid);
  elsif kind = 'guardian' then
    insert into public.players (first_name, last_name, is_junior)
    values ('Sam', 'Smith', true) returning id into pid;
    insert into tests.player_ids values ('junior', pid);
    insert into public.player_guardians (guardian_user_id, player_id, relationship)
    values (uid, pid, 'parent');
  else
    insert into public.user_roles (user_id, role)
    values (uid, case when kind = 'admin_without_mfa' then 'admin' else kind end::public.capability);
  end if;
  return uid;
end;
$$;

create function tests.authenticate_as_persona(kind text)
returns void
language sql
as $$
  select tests.authenticate_as(kind, case when kind in ('admin','shop') then 'aal2' else 'aal1' end);
$$;

-- Test roles must be able to call the helpers.
grant usage on schema tests to anon, authenticated, service_role;
grant execute on all functions in schema tests to anon, authenticated, service_role;

select plan(1);
select ok(true, 'test helpers installed');
select * from finish();
