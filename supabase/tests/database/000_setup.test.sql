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
--                                       Kind other_scorer = a second user holding only the scorer role.
--
-- Match fixtures (SECURITY DEFINER, call from any role; data lives in the test's transaction):
--   tests.seed_upcoming_match(xi_size int default 11) returns uuid
--                                       fresh season/competition/opponent + an 'upcoming' club-mode match
--                                       (our_team_side 'home', overs 20) + a squad of xi_size + 2 active adult
--                                       club players (first_name 'Squad', last_name 'P<n>').
--   tests.squad_player(match_id, n)     players.id of squad member n (1-based).
--   tests.xi_json(match_id, ours, n default xi_size, short_side default false) returns jsonb
--                                       a valid start_match side payload {"short_side": bool, "players": [...]}:
--                                       ours = squad players 1..n by player_id; otherwise opposition names 'Opp <i>';
--                                       entry 1 is captain, entry 2 (or 1 if n = 1) keeper, batting_order = i.
--   tests.match_player_id(match_id, side team_side, batting_order int)
--                                       match_players.id at that batting position after start_match.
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
  select array['club_writable','feature_enabled','assert_writable','has_capability','public_players_rows','is_legal_delivery','counts_as_ball_faced','is_bowler_wicket','is_team_wicket','bowler_runs','breaks_maiden','public_match_players_rows','match_scoring_status_rows','public_selections_rows','create_order_impl','get_order_by_token_impl','submit_enquiry_impl']::text[];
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
  if kind not in ('scorer','other_scorer','coach','shop','admin','admin_without_mfa','player','other_player','guardian') then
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
    values (uid, case kind when 'admin_without_mfa' then 'admin' when 'other_scorer' then 'scorer' else kind end::public.capability);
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

create table tests.match_squads (match_id uuid not null, n int not null, player_id uuid not null,
  primary key (match_id, n));

create function tests.seed_upcoming_match(xi_size int default 11)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  sid uuid;
  cid uuid;
  oid uuid;
  mid uuid;
  pid uuid;
begin
  insert into public.seasons (name, start_date, end_date)
  values ('Test season', date '2026-01-01', date '2026-12-31') returning id into sid;
  insert into public.competitions (name, season_id, xi_size, overs_per_innings, match_format)
  values ('Test league', sid, seed_upcoming_match.xi_size, 20, 't20') returning id into cid;
  insert into public.opponents (canonical_name)
  values ('Opposition ' || gen_random_uuid()::text) returning id into oid;
  insert into public.matches (season_id, competition_id, opponent_id, match_date, xi_size)
  values (sid, cid, oid, now() + interval '1 day', seed_upcoming_match.xi_size) returning id into mid;
  for i in 1 .. seed_upcoming_match.xi_size + 2 loop
    insert into public.players (first_name, last_name) values ('Squad', 'P' || i) returning id into pid;
    insert into tests.match_squads values (mid, i, pid);
  end loop;
  return mid;
end;
$$;

create function tests.squad_player(match_id uuid, n int)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select s.player_id from tests.match_squads s where s.match_id = squad_player.match_id and s.n = squad_player.n;
$$;

create function tests.xi_json(match_id uuid, ours boolean, n int default null, short_side boolean default false)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('short_side', xi_json.short_side, 'players', jsonb_agg(
    case when xi_json.ours then jsonb_build_object('player_id', tests.squad_player(xi_json.match_id, i))
         else jsonb_build_object('name', 'Opp ' || i) end
    || jsonb_build_object('is_captain', i = 1,
                          'is_keeper', i = least(2, coalesce(xi_json.n, m.xi_size)),
                          'batting_order', i)
    order by i))
  from public.matches m, generate_series(1, coalesce(xi_json.n, m.xi_size)) i
  where m.id = xi_json.match_id
  group by m.id;
$$;

create function tests.match_player_id(match_id uuid, side public.team_side, batting_order int)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select mp.id from public.match_players mp
   where mp.match_id = match_player_id.match_id and mp.side = match_player_id.side
     and mp.batting_order = match_player_id.batting_order;
$$;

-- Test roles must be able to call the helpers.
grant usage on schema tests to anon, authenticated, service_role;
grant execute on all functions in schema tests to anon, authenticated, service_role;

select plan(1);
select ok(true, 'test helpers installed');
select * from finish();
