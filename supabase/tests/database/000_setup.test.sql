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
--   tests.seed_match() returns uuid     a COMPLETED mini-match built through the real RPCs (acquire_scoring_lock,
--                                       start_match, start_innings, record_ball, end_innings, complete_match) as
--                                       the 'scorer' persona, so stats views see real data. Call it as the
--                                       superuser BEFORE authenticating (it authenticates as the scorer and
--                                       clears authentication when done). Club = home, 11 a side, squad
--                                       'Squad P<n>' = batting order n; opposition 'Opp <n>'.
--                                       Innings 1 (home bats, 21 runs, 24 legal balls, bowled by Opp 11 / Opp 10):
--                                         P1 11 (13 b, 4+6) bowled; P2 run out as NON-striker having faced 0 balls;
--                                         P3 1 (5 b) retired hurt (not out); P4 never faces (not out); P5 2 (6 b) not
--                                         out; over 0 is a maiden for Opp 11 with a bye; a wide in over 1; a 5-run
--                                         penalty (non-delivery) in over 3.
--                                       Innings 2 (away bats, 2 runs): P11 bowls over 0 (2 wickets: P5 catch,
--                                         P11 caught-and-bowled; a wide so no maiden), P10 bowls over 1 (a maiden
--                                         with a bye). Home wins by 19 runs.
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
  select array['club_writable','feature_enabled','known_features','assert_writable','has_capability','public_players_rows','is_legal_delivery','counts_as_ball_faced','is_bowler_wicket','is_team_wicket','bowler_runs','breaks_maiden','public_match_players_rows','match_scoring_status_rows','public_selections_rows','create_order_impl','get_order_by_token_impl','submit_enquiry_impl','innings_runs','player_names_rows','hide_junior_lists','create_order_with_confirmation','over_phase','request_payment_proof_upload_impl','attach_payment_proof_impl','proof_upload_allowed','proof_file_retired','gallery_photo_visible','gallery_object_visible','public_gallery_people_rows']::text[];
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

create function tests.seed_match()
returns uuid
language plpgsql
as $$
declare
  mid uuid := tests.seed_upcoming_match(11);
  sess uuid := gen_random_uuid();
  inn uuid;
  seq int;
  spec jsonb;
  patch jsonb;
  ball jsonb;
  bat_side public.team_side;
  fld_side public.team_side;
  -- [innings, batter, non_striker, bowler, patch]; patch keys: dismissed ('b'|'n'), fielder (fielding order), rest = ball columns
  balls constant jsonb := '[
    [1,1,2,11,{}],[1,1,2,11,{}],[1,1,2,11,{"extras_type":"bye","extras_runs":1}],[1,1,2,11,{}],[1,1,2,11,{}],[1,1,2,11,{}],
    [1,1,2,10,{"runs_off_bat":4,"is_boundary_four":true}],[1,1,2,10,{"runs_off_bat":6,"is_boundary_six":true}],
    [1,1,2,10,{"runs_off_bat":1}],[1,1,2,10,{"extras_type":"wide","extras_runs":1}],[1,1,2,10,{}],[1,1,2,10,{}],[1,1,2,10,{}],
    [1,1,2,11,{"dismissal_type":"bowled","dismissed":"b"}],[1,3,2,11,{}],
    [1,3,2,11,{"runs_off_bat":1,"dismissal_type":"run_out","dismissed":"n","fielder":3}],
    [1,3,4,11,{}],[1,3,4,11,{}],[1,3,4,11,{}],
    [1,3,4,10,{"extras_type":"penalty","extras_runs":5,"is_non_delivery":true}],
    [1,3,4,10,{"dismissal_type":"retired_hurt","dismissed":"b","is_non_delivery":true}],
    [1,5,4,10,{"runs_off_bat":2}],[1,5,4,10,{}],[1,5,4,10,{}],[1,5,4,10,{}],[1,5,4,10,{}],[1,5,4,10,{}],
    [2,1,2,11,{}],[2,1,2,11,{"dismissal_type":"caught","dismissed":"b","fielder":5}],
    [2,3,2,11,{"dismissal_type":"caught","dismissed":"b","fielder":11}],
    [2,4,2,11,{"extras_type":"wide","extras_runs":1}],[2,4,2,11,{}],[2,4,2,11,{}],[2,4,2,11,{}],
    [2,4,2,10,{"extras_type":"bye","extras_runs":1}],[2,4,2,10,{}],[2,4,2,10,{}],[2,4,2,10,{}],[2,4,2,10,{}],[2,4,2,10,{}]
  ]'::jsonb;
begin
  perform tests.make_persona('scorer');
  perform tests.authenticate_as_persona('scorer');
  perform public.acquire_scoring_lock(mid, sess);
  perform public.start_match(mid, tests.xi_json(mid, true), tests.xi_json(mid, false), 'home', 'bat');
  for n in 1 .. 2 loop
    bat_side := (case n when 1 then 'home' else 'away' end)::public.team_side;
    fld_side := (case n when 1 then 'away' else 'home' end)::public.team_side;
    inn := public.start_innings(mid, n, tests.match_player_id(mid, bat_side, 1),
      tests.match_player_id(mid, bat_side, 2), tests.match_player_id(mid, fld_side, 11));
    seq := 1;
    for spec in select e from jsonb_array_elements(balls) e where (e ->> 0)::int = n loop
      patch := spec -> 4;
      ball := jsonb_build_object('id', gen_random_uuid(), 'innings_id', inn,
        'batter_id', tests.match_player_id(mid, bat_side, (spec ->> 1)::int),
        'non_striker_id', tests.match_player_id(mid, bat_side, (spec ->> 2)::int),
        'bowler_id', tests.match_player_id(mid, fld_side, (spec ->> 3)::int)) || (patch - 'dismissed' - 'fielder');
      if patch ? 'dismissed' then
        ball := ball || jsonb_build_object('dismissed_player_id', tests.match_player_id(mid, bat_side,
          case patch ->> 'dismissed' when 'b' then (spec ->> 1)::int else (spec ->> 2)::int end));
      end if;
      if patch ? 'fielder' then
        ball := ball || jsonb_build_object('fielder_id', tests.match_player_id(mid, fld_side, (patch ->> 'fielder')::int));
      end if;
      perform public.record_ball(ball, seq, sess);
      seq := seq + 1;
    end loop;
    perform public.end_innings(inn, 'Test innings', sess);
  end loop;
  perform public.complete_match(mid, sess);
  perform tests.clear_authentication();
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

-- Suspension meta-test (Review Focus 4, 001_meta `suspended_blocks_all_write_rpcs`).
-- Write RPCs = public functions with a private.<name>_impl counterpart, minus this allowlist.
--   mark_notifications_read, withdraw_consent: writes allowed while suspended (spec §7.12).
--   get_order_by_token: a read (its only write is the rate-limit counter).
--   my_capabilities: a read (has no _impl; listed for completeness).
--   list_audit_events: an admin read.
--   list_scorers, my_pending_handover: scorer reads (handover).
--   set_email_notifications: a personal preference (like marking notifications read).
--   email_delivery_status, list_email_failures: admin reads.
--   list_outstanding_fees: a shop/admin read.
--   export_my_data, prepare_my_erasure: POPIA rights (access, erasure) that work while suspended.
--   release_scoring_lock: letting go of the lock is housekeeping, allowed while suspended.
--   erase_audit_subject: the service role's erasure step (no member may call it).
create function tests.suspension_exempt_rpcs()
returns text[]
language sql
immutable
as $$
  select array['mark_notifications_read','withdraw_consent','get_order_by_token','my_capabilities','list_audit_events',
               'list_scorers','my_pending_handover','set_email_notifications','email_delivery_status',
               'list_email_failures','list_outstanding_fees','export_my_data','prepare_my_erasure','erase_audit_subject','release_scoring_lock','list_safeguarding_overview','list_coaches','my_safeguarding_status','list_guardian_invites','my_guardian_invites']::text[];
$$;

create function tests.write_rpcs()
returns setof text
language sql
stable
as $$
  select distinct p.proname::text
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and exists (select 1 from pg_proc i
                  where i.pronamespace = 'private'::regnamespace and i.proname = p.proname || '_impl')
     and p.proname <> all (tests.suspension_exempt_rpcs())
   order by 1;
$$;

-- SQL argument list used to call each write RPC while suspended. Every entry must reach the
-- RPC's CLUB_SUSPENDED check (admin aal2 caller; random ids are fine because every RPC checks
-- writability before looking anything up). A new write RPC with no entry here FAILS the meta-test.
-- Shape-validating RPCs need well-formed input because their shape checks precede assert_writable:
--   record_ball: ball needs id + innings_id (a fresh id, so the idempotent-replay exemption is not taken);
--   correct_ball: patch must be a non-empty object of correctable fields.
create function tests.dummy_rpc_args(name text)
returns text
language sql
immutable
as $$
  select case name
    when 'record_match_result' then $a$gen_random_uuid(), '{"result_type":"win"}'::jsonb$a$
    when 'import_learners' then $a$gen_random_uuid(), '[]'::jsonb$a$
    when 'invite_guardian' then $a$gen_random_uuid(), 'invitee@test.local'$a$
    when 'remind_guardians' then $a$$a$
    when 'accept_guardian_invite' then $a$gen_random_uuid(), 'parent', 'v1'$a$
    when 'decline_guardian_invite' then $a$gen_random_uuid()$a$
    when 'abandon_match' then $a$gen_random_uuid(), 'rain'$a$
    when 'accept_handover' then $a$gen_random_uuid(), gen_random_uuid()$a$
    when 'acquire_scoring_lock' then $a$gen_random_uuid(), gen_random_uuid()$a$
    when 'add_dependant' then $a$'Dee', 'Pendant', current_date - 3650, 'parent'$a$
    when 'amend_match_setup' then $a$gen_random_uuid(), '{}'::jsonb, '{}'::jsonb$a$
    when 'attach_payment_proof' then $a$gen_random_uuid(), null::text, 'x/y.png'$a$
    when 'announce_selection' then $a$gen_random_uuid()$a$
    when 'award_penalty_runs' then $a$gen_random_uuid(), 'home'::public.team_side, 1, 'reason', gen_random_uuid()$a$
    when 'cancel_claim' then $a$gen_random_uuid()$a$
    when 'cancel_order' then $a$gen_random_uuid(), 'reason'$a$
    when 'complete_match' then $a$gen_random_uuid(), gen_random_uuid()$a$
    when 'confirm_selection' then $a$gen_random_uuid(), gen_random_uuid()$a$
    when 'correct_ball' then $a$gen_random_uuid(), '{"commentary":"x"}'::jsonb, gen_random_uuid()$a$
    when 'create_my_player' then $a$'Cee', 'Player', date '1990-01-01', null::text$a$
    when 'create_order' then $a$'[]'::jsonb, '{}'::jsonb, null::uuid$a$
    when 'declare_innings' then $a$gen_random_uuid(), gen_random_uuid()$a$
    when 'end_innings' then $a$gen_random_uuid(), 'reason', gen_random_uuid()$a$
    when 'fulfil_order' then $a$gen_random_uuid()$a$
    when 'add_gallery_photo' then $a$gen_random_uuid(), gen_random_uuid(), 'alt', null::text, 10, 10$a$
    when 'delete_gallery_album' then $a$gen_random_uuid()$a$
    when 'delete_gallery_photo' then $a$gen_random_uuid()$a$
    when 'reorder_gallery_photos' then $a$gen_random_uuid(), '{}'::uuid[]$a$
    when 'save_gallery_album' then $a$null::uuid, 'Title', null::text, current_date, null::uuid, false$a$
    when 'set_gallery_photos_published' then $a$'{}'::uuid[], true$a$
    when 'update_gallery_photo' then $a$gen_random_uuid(), 'alt', null::text, '{}'::uuid[]$a$
    when 'give_consent' then $a$gen_random_uuid(), 'photo', 'v1'$a$
    when 'grant_role' then $a$gen_random_uuid(), 'coach'::public.capability$a$
    when 'invite_dependant_claim' then $a$gen_random_uuid(), 'invitee@test.local'$a$
    when 'mark_order_paid' then $a$gen_random_uuid(), 'ref'$a$
    when 'record_ball' then $a$jsonb_build_object('id', gen_random_uuid(), 'innings_id', gen_random_uuid()), 1, gen_random_uuid()$a$
    when 'refund_order' then $a$gen_random_uuid(), 'reason'$a$
    when 'request_payment_proof_upload' then $a$gen_random_uuid(), null::text, 'image/png', 1000$a$
    when 'renew_scoring_lock' then $a$gen_random_uuid(), gen_random_uuid()$a$
    when 'request_handover' then $a$gen_random_uuid(), gen_random_uuid()$a$
    when 'revise_innings' then $a$gen_random_uuid(), 10, null::int, false, gen_random_uuid()$a$
    when 'retry_email' then $a$gen_random_uuid()$a$
    when 'review_claim' then $a$gen_random_uuid(), true, 'note'$a$
    when 'revoke_role' then $a$gen_random_uuid(), 'coach'::public.capability$a$
    when 'save_safeguarding_check' then $a$null::uuid, gen_random_uuid(), null::text, 'nrso', null::text, current_date, null::date, null::text$a$
    when 'delete_safeguarding_check' then $a$gen_random_uuid()$a$
    when 'save_selection' then $a$gen_random_uuid(), '[]'::jsonb$a$
    when 'set_match_free_hit' then $a$gen_random_uuid(), false, gen_random_uuid()$a$
    when 'save_squad' then $a$gen_random_uuid(), gen_random_uuid(), array[]::uuid[]$a$
    when 'save_team_coaches' then $a$gen_random_uuid(), array[]::uuid[]$a$
    when 'merge_teams' then $a$gen_random_uuid(), gen_random_uuid()$a$
    when 'rename_opposition_player' then $a$gen_random_uuid(), 'x', 'y'$a$
    when 'start_innings' then $a$gen_random_uuid(), 1, gen_random_uuid(), gen_random_uuid(), gen_random_uuid()$a$
    when 'start_match' then $a$gen_random_uuid(), '{}'::jsonb, '{}'::jsonb, 'home'::public.team_side, 'bat'::public.toss_decision$a$
    when 'submit_availability' then $a$gen_random_uuid(), gen_random_uuid(), 'available', null::text$a$
    when 'submit_match_availability' then $a$gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), 'available', null::text$a$
    when 'submit_claim' then $a$gen_random_uuid(), null::text$a$
    when 'submit_enquiry' then $a$'Name', 'enquirer@test.local', null::text, 'Subject', 'Message'$a$
    when 'undo_last_ball' then $a$gen_random_uuid(), gen_random_uuid()$a$
    when 'update_my_player_private' then $a$gen_random_uuid(), '{}'::jsonb$a$
    when 'withdraw_selection' then $a$gen_random_uuid(), gen_random_uuid(), 'reason'$a$
  end;
$$;

-- Calls every write RPC as the current caller and returns '<rpc>: <problem>' for each one that did
-- not raise CLUB_SUSPENDED (missing dummy args, other error, or no error). Each call runs in its own
-- subtransaction, so nothing it might write survives.
create function tests.suspended_rpc_failures()
returns text[]
language plpgsql
as $$
declare
  rpc text;
  args text;
  failures text[] := array[]::text[];
begin
  for rpc in select * from tests.write_rpcs() loop
    args := tests.dummy_rpc_args(rpc);
    if args is null then
      failures := failures || (rpc || ': no tests.dummy_rpc_args entry');
      continue;
    end if;
    begin
      execute format('select public.%I(%s)', rpc, args);
      failures := failures || (rpc || ': succeeded while suspended');
    exception when others then
      if sqlstate <> 'P0001' or sqlerrm <> 'CLUB_SUSPENDED' then
        failures := failures || (rpc || ': ' || sqlstate || ' ' || sqlerrm);
      end if;
    end;
  end loop;
  return failures;
end;
$$;

-- Test roles must be able to call the helpers.
grant usage on schema tests to anon, authenticated, service_role;
grant execute on all functions in schema tests to anon, authenticated, service_role;

select plan(1);
select ok(true, 'test helpers installed');
select * from finish();
