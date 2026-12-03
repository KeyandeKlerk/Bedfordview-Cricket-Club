begin;
select plan(68);

select tests.make_persona('scorer');
select tests.make_persona('other_scorer');
select tests.make_persona('player');

create temp table t (k text primary key, v uuid);
grant select, insert on t to anon, authenticated;
insert into t values ('m', tests.seed_upcoming_match(11)), ('pro', tests.seed_upcoming_match(11)),
  ('susp', tests.seed_upcoming_match(11)), ('away', tests.seed_upcoming_match(11)),
  ('s1', '00000000-0000-0000-0000-000000000051');
create function pg_temp.v(key text) returns uuid language sql stable as $$ select v from t where k = key $$;
grant execute on function pg_temp.v(text) to anon, authenticated;

-- start_match statement for match key with given sides (jsonb literals) and toss.
create function pg_temp.sm(key text, home jsonb, away jsonb, toss text default 'home', decision text default 'bat')
returns text language sql stable as $$
  select format($q$select public.start_match(%L, %L::jsonb, %L::jsonb, %L, %L)$q$, pg_temp.v(key), home, away, toss, decision);
$$;
grant execute on function pg_temp.sm(text, jsonb, jsonb, text, text) to anon, authenticated;
-- side payload with one entry patched
create function pg_temp.patch(xi jsonb, idx int, patch jsonb) returns jsonb language sql immutable as $$
  select jsonb_set(xi, array['players', idx::text], (xi -> 'players' -> idx) || patch);
$$;
grant execute on function pg_temp.patch(jsonb, int, jsonb) to anon, authenticated;

update public.matches set scoring_mode = 'professional' where id = pg_temp.v('pro');
update public.matches set our_team_side = 'away' where id = pg_temp.v('away');
update public.players set archived_at = now() where id = tests.squad_player(pg_temp.v('m'), 12);
update public.players set is_active = false where id = tests.squad_player(pg_temp.v('m'), 13);

-- ── Who may start ──
select tests.authenticate_as_persona('player');
select tests.expect_error(pg_temp.sm('m', tests.xi_json(pg_temp.v('m'), true), tests.xi_json(pg_temp.v('m'), false)), 'FORBIDDEN');
select tests.clear_authentication();

select tests.authenticate_as_persona('scorer');
select throws_ok(pg_temp.sm('m', tests.xi_json(pg_temp.v('m'), true), tests.xi_json(pg_temp.v('m'), false)),
  'P0001', 'NOT_LOCK_HOLDER', 'start_match_requires_lock');
select public.acquire_scoring_lock(pg_temp.v('m'), pg_temp.v('s1'));
select tests.clear_authentication();

select tests.authenticate_as_persona('other_scorer');
select tests.expect_error(pg_temp.sm('m', tests.xi_json(pg_temp.v('m'), true), tests.xi_json(pg_temp.v('m'), false)), 'NOT_LOCK_HOLDER');
select tests.clear_authentication();

-- ── XI validation (scorer holds the lock on m) ──
select tests.authenticate_as_persona('scorer');
select throws_ok(pg_temp.sm('m', tests.xi_json(pg_temp.v('m'), true, 10), tests.xi_json(pg_temp.v('m'), false)),
  'P0001', 'INVALID_INPUT', 'start_match_wrong_xi_size');
select tests.expect_error(pg_temp.sm('m', tests.xi_json(pg_temp.v('m'), true), tests.xi_json(pg_temp.v('m'), false, 10)), 'INVALID_INPUT');
-- more than xi_size is rejected even when flagged short
select tests.expect_error(pg_temp.sm('m', tests.xi_json(pg_temp.v('m'), true), tests.xi_json(pg_temp.v('m'), false, 12, true)), 'INVALID_INPUT');
-- short side needs at least 2
select tests.expect_error(pg_temp.sm('m', tests.xi_json(pg_temp.v('m'), true), tests.xi_json(pg_temp.v('m'), false, 1, true)), 'INVALID_INPUT');
select throws_ok(pg_temp.sm('m', tests.xi_json(pg_temp.v('m'), true), pg_temp.patch(tests.xi_json(pg_temp.v('m'), false), 3, '{"is_captain": true}')),
  'P0001', 'INVALID_INPUT', 'two_captains_rejected');
select tests.expect_error(pg_temp.sm('m', pg_temp.patch(tests.xi_json(pg_temp.v('m'), true), 1, '{"is_keeper": false}'), tests.xi_json(pg_temp.v('m'), false)), 'INVALID_INPUT');
select tests.expect_error(pg_temp.sm('m', pg_temp.patch(tests.xi_json(pg_temp.v('m'), true), 0, '{"is_captain": false}'), tests.xi_json(pg_temp.v('m'), false)), 'INVALID_INPUT');
-- archived / inactive / duplicate / unknown club players
select tests.expect_error(pg_temp.sm('m', pg_temp.patch(tests.xi_json(pg_temp.v('m'), true), 4, jsonb_build_object('player_id', tests.squad_player(pg_temp.v('m'), 12))), tests.xi_json(pg_temp.v('m'), false)), 'INVALID_INPUT');
select tests.expect_error(pg_temp.sm('m', pg_temp.patch(tests.xi_json(pg_temp.v('m'), true), 4, jsonb_build_object('player_id', tests.squad_player(pg_temp.v('m'), 13))), tests.xi_json(pg_temp.v('m'), false)), 'INVALID_INPUT');
select tests.expect_error(pg_temp.sm('m', pg_temp.patch(tests.xi_json(pg_temp.v('m'), true), 4, jsonb_build_object('player_id', tests.squad_player(pg_temp.v('m'), 1))), tests.xi_json(pg_temp.v('m'), false)), 'INVALID_INPUT');
select tests.expect_error(pg_temp.sm('m', pg_temp.patch(tests.xi_json(pg_temp.v('m'), true), 4, jsonb_build_object('player_id', gen_random_uuid())), tests.xi_json(pg_temp.v('m'), false)), 'INVALID_INPUT');
-- club entries need player_id (no free-text names); opposition entries need name (no player_id)
select tests.expect_error(pg_temp.sm('m', pg_temp.patch(tests.xi_json(pg_temp.v('m'), true), 4, '{"name": "Ringer"}'), tests.xi_json(pg_temp.v('m'), false)), 'INVALID_INPUT');
select tests.expect_error(pg_temp.sm('m', tests.xi_json(pg_temp.v('m'), true), pg_temp.patch(tests.xi_json(pg_temp.v('m'), false), 4, jsonb_build_object('player_id', tests.squad_player(pg_temp.v('m'), 11)))), 'INVALID_INPUT');
select tests.expect_error(pg_temp.sm('m', tests.xi_json(pg_temp.v('m'), true), pg_temp.patch(tests.xi_json(pg_temp.v('m'), false), 4, '{"name": "  "}')), 'INVALID_INPUT');
-- duplicate batting order, malformed payload, missing toss
select tests.expect_error(pg_temp.sm('m', pg_temp.patch(tests.xi_json(pg_temp.v('m'), true), 4, '{"batting_order": 1}'), tests.xi_json(pg_temp.v('m'), false)), 'INVALID_INPUT');
select tests.expect_error(pg_temp.sm('m', '"eleven"'::jsonb, tests.xi_json(pg_temp.v('m'), false)), 'INVALID_INPUT');
select tests.expect_error(format($$select public.start_match(%L, %L::jsonb, %L::jsonb, null, null)$$, pg_temp.v('m'), tests.xi_json(pg_temp.v('m'), true), tests.xi_json(pg_temp.v('m'), false)), 'INVALID_INPUT');
select tests.clear_authentication();
select is((select count(*) from public.match_players where match_id = pg_temp.v('m')), 0::bigint, 'failed_start_writes_nothing');

-- ── Successful start ──
select tests.authenticate_as_persona('scorer');
select lives_ok(pg_temp.sm('m', tests.xi_json(pg_temp.v('m'), true), tests.xi_json(pg_temp.v('m'), false, 9, true), 'home', 'bat'), 'start_match_with_short_opposition');
select is((select row(status, toss_won_by, toss_decision)::text from public.matches where id = pg_temp.v('m')),
  row('in_progress'::public.match_status, 'home'::public.team_side, 'bat'::public.toss_decision)::text, 'start_match_sets_status_and_toss');
select is((select count(*) from public.match_players where match_id = pg_temp.v('m') and side = 'home' and player_id is not null), 11::bigint, 'our_side_players_by_id');
select is((select count(*) from public.match_players where match_id = pg_temp.v('m') and side = 'away' and player_id is null and display_name like 'Opp %'), 9::bigint, 'opposition_by_name');
select is((select count(*) from public.match_players where match_id = pg_temp.v('m') and is_captain), 2::bigint, 'one_captain_each_side');
select tests.expect_error(pg_temp.sm('m', tests.xi_json(pg_temp.v('m'), true), tests.xi_json(pg_temp.v('m'), false)), 'INVALID_TRANSITION');

-- ── Amend before first ball ──
select lives_ok(format($$select public.amend_match_setup(%L, %L::jsonb, %L::jsonb)$$, pg_temp.v('m'),
  tests.xi_json(pg_temp.v('m'), true), pg_temp.patch(pg_temp.patch(tests.xi_json(pg_temp.v('m'), false), 0, '{"is_captain": false}'), 5, '{"is_captain": true}')),
  'amend_before_first_ball');
select is((select display_name from public.match_players where match_id = pg_temp.v('m') and side = 'away' and is_captain), 'Opp 6', 'amend_replaces_setup');
select is((select count(*) from public.match_players where match_id = pg_temp.v('m') and side = 'away'), 11::bigint, 'amend_replaces_short_side');
-- Amend after openers are picked (no ball yet): the openers-only innings is removed, match stays in progress,
-- and start_innings works again with the new match_players.
select isnt(public.start_innings(pg_temp.v('m'), 1, tests.match_player_id(pg_temp.v('m'), 'home', 1),
  tests.match_player_id(pg_temp.v('m'), 'home', 2), tests.match_player_id(pg_temp.v('m'), 'away', 11)), null, 'start_innings_before_amend');
select lives_ok(format($$select public.amend_match_setup(%L, %L::jsonb, %L::jsonb)$$, pg_temp.v('m'),
  tests.xi_json(pg_temp.v('m'), true), tests.xi_json(pg_temp.v('m'), false)), 'amend_after_openers_before_first_ball');
select is((select count(*) from public.innings where match_id = pg_temp.v('m')), 0::bigint, 'amend_removes_openers_only_innings');
select is((select status from public.matches where id = pg_temp.v('m')), 'in_progress'::public.match_status, 'amend_keeps_match_in_progress');
select isnt(public.start_innings(pg_temp.v('m'), 1, tests.match_player_id(pg_temp.v('m'), 'home', 1),
  tests.match_player_id(pg_temp.v('m'), 'home', 2), tests.match_player_id(pg_temp.v('m'), 'away', 11)), null, 'start_innings_works_after_amend');
select lives_ok(format($$select public.amend_match_setup(%L, %L::jsonb, %L::jsonb)$$, pg_temp.v('m'),
  tests.xi_json(pg_temp.v('m'), true), tests.xi_json(pg_temp.v('m'), false)), 'amend_again_clears_innings');
select is((select count(*) from public.innings where match_id = pg_temp.v('m')), 0::bigint, 'second_amend_removes_innings');
select tests.expect_error(format($$select public.amend_match_setup(%L, %L::jsonb, %L::jsonb)$$, pg_temp.v('m'),
  tests.xi_json(pg_temp.v('m'), true, 10), tests.xi_json(pg_temp.v('m'), false)), 'INVALID_INPUT');
select tests.expect_error(format($$select public.amend_match_setup(%L, %L::jsonb, %L::jsonb)$$, pg_temp.v('away'),
  tests.xi_json(pg_temp.v('away'), false), tests.xi_json(pg_temp.v('away'), true)), 'NOT_LOCK_HOLDER');

-- ── start_innings ──
select tests.expect_error(format($$select public.start_innings(%L, 2, %L, %L, %L)$$, pg_temp.v('m'),
  tests.match_player_id(pg_temp.v('m'), 'home', 1), tests.match_player_id(pg_temp.v('m'), 'home', 2), tests.match_player_id(pg_temp.v('m'), 'away', 11)), 'INVALID_INPUT');
-- home won the toss and bats: away batting first contradicts the toss
select tests.expect_error(format($$select public.start_innings(%L, 1, %L, %L, %L)$$, pg_temp.v('m'),
  tests.match_player_id(pg_temp.v('m'), 'away', 1), tests.match_player_id(pg_temp.v('m'), 'away', 2), tests.match_player_id(pg_temp.v('m'), 'home', 11)), 'INVALID_INPUT');
-- bowler from the batting side / striker = non-striker / batters split across sides
select tests.expect_error(format($$select public.start_innings(%L, 1, %L, %L, %L)$$, pg_temp.v('m'),
  tests.match_player_id(pg_temp.v('m'), 'home', 1), tests.match_player_id(pg_temp.v('m'), 'home', 2), tests.match_player_id(pg_temp.v('m'), 'home', 11)), 'INVALID_INPUT');
select tests.expect_error(format($$select public.start_innings(%L, 1, %L, %L, %L)$$, pg_temp.v('m'),
  tests.match_player_id(pg_temp.v('m'), 'home', 1), tests.match_player_id(pg_temp.v('m'), 'home', 1), tests.match_player_id(pg_temp.v('m'), 'away', 11)), 'INVALID_INPUT');
select tests.expect_error(format($$select public.start_innings(%L, 1, %L, %L, %L)$$, pg_temp.v('m'),
  tests.match_player_id(pg_temp.v('m'), 'home', 1), tests.match_player_id(pg_temp.v('m'), 'away', 2), tests.match_player_id(pg_temp.v('m'), 'away', 11)), 'INVALID_INPUT');
-- a match_player of another match
select tests.expect_error(format($$select public.start_innings(%L, 1, %L, %L, %L)$$, pg_temp.v('m'),
  tests.match_player_id(pg_temp.v('m'), 'home', 1), gen_random_uuid(), tests.match_player_id(pg_temp.v('m'), 'away', 11)), 'INVALID_INPUT');

insert into t values ('i1', public.start_innings(pg_temp.v('m'), 1,
  tests.match_player_id(pg_temp.v('m'), 'home', 1), tests.match_player_id(pg_temp.v('m'), 'home', 2), tests.match_player_id(pg_temp.v('m'), 'away', 11)));
select is((select row(status, batting_side, innings_number)::text from public.innings where id = pg_temp.v('i1')),
  row('in_progress'::public.innings_status, 'home'::public.team_side, 1)::text, 'start_innings_sets_in_progress');
select is((select row(opening_striker_id, opening_non_striker_id, opening_bowler_id)::text from public.innings where id = pg_temp.v('i1')),
  row(tests.match_player_id(pg_temp.v('m'), 'home', 1), tests.match_player_id(pg_temp.v('m'), 'home', 2), tests.match_player_id(pg_temp.v('m'), 'away', 11))::text,
  'start_innings_records_openers');
-- Re-calling for the current innings before its first ball replaces the openers.
select is(public.start_innings(pg_temp.v('m'), 1, tests.match_player_id(pg_temp.v('m'), 'home', 2),
  tests.match_player_id(pg_temp.v('m'), 'home', 1), tests.match_player_id(pg_temp.v('m'), 'away', 10)), pg_temp.v('i1'), 'start_innings_repeat_replaces_openers');
select is((select opening_striker_id from public.innings where id = pg_temp.v('i1')), tests.match_player_id(pg_temp.v('m'), 'home', 2), 'openers_replaced');
-- Next innings while the current one is in progress.
select tests.expect_error(format($$select public.start_innings(%L, 2, %L, %L, %L)$$, pg_temp.v('m'),
  tests.match_player_id(pg_temp.v('m'), 'away', 1), tests.match_player_id(pg_temp.v('m'), 'away', 2), tests.match_player_id(pg_temp.v('m'), 'home', 11)), 'INVALID_TRANSITION');
select tests.clear_authentication();

-- First ball bowled (inserted directly here; record_ball arrives in Task 9).
insert into public.ball_events (innings_id, match_id, sequence_number, over_number, ball_in_over, batter_id, non_striker_id, bowler_id)
  values (pg_temp.v('i1'), pg_temp.v('m'), 1, 0, 0, tests.match_player_id(pg_temp.v('m'), 'home', 2),
          tests.match_player_id(pg_temp.v('m'), 'home', 1), tests.match_player_id(pg_temp.v('m'), 'away', 10));
select tests.authenticate_as_persona('scorer');
select throws_ok(format($$select public.amend_match_setup(%L, %L::jsonb, %L::jsonb)$$, pg_temp.v('m'),
  tests.xi_json(pg_temp.v('m'), true), tests.xi_json(pg_temp.v('m'), false)), 'P0001', 'MATCH_STARTED', 'amend_after_first_ball');
select tests.expect_error(format($$select public.start_innings(%L, 1, %L, %L, %L)$$, pg_temp.v('m'),
  tests.match_player_id(pg_temp.v('m'), 'home', 1), tests.match_player_id(pg_temp.v('m'), 'home', 2), tests.match_player_id(pg_temp.v('m'), 'away', 11)), 'INVALID_INPUT');
select tests.clear_authentication();

-- Innings break → second innings.
update public.innings set status = 'completed' where id = pg_temp.v('i1');
update public.matches set status = 'innings_break' where id = pg_temp.v('m');
select tests.authenticate_as_persona('scorer');
select tests.expect_error(format($$select public.start_innings(%L, 2, %L, %L, %L)$$, pg_temp.v('m'),
  tests.match_player_id(pg_temp.v('m'), 'home', 3), tests.match_player_id(pg_temp.v('m'), 'home', 4), tests.match_player_id(pg_temp.v('m'), 'away', 11)), 'INVALID_INPUT');
select isnt(public.start_innings(pg_temp.v('m'), 2, tests.match_player_id(pg_temp.v('m'), 'away', 1),
  tests.match_player_id(pg_temp.v('m'), 'away', 2), tests.match_player_id(pg_temp.v('m'), 'home', 11)), null, 'second_innings_started');
select is((select status from public.matches where id = pg_temp.v('m')), 'in_progress'::public.match_status, 'start_innings_resumes_match_from_break');
select tests.clear_authentication();

-- Only the lock holder may start an innings.
select tests.authenticate_as_persona('other_scorer');
select tests.expect_error(format($$select public.start_innings(%L, 3, %L, %L, %L)$$, pg_temp.v('m'),
  tests.match_player_id(pg_temp.v('m'), 'home', 3), tests.match_player_id(pg_temp.v('m'), 'home', 4), tests.match_player_id(pg_temp.v('m'), 'away', 11)), 'NOT_LOCK_HOLDER');
select tests.clear_authentication();

-- ── Amend on a match that has not started ──
select tests.authenticate_as_persona('other_scorer');
select public.acquire_scoring_lock(pg_temp.v('away'), gen_random_uuid());
select tests.expect_error(format($$select public.amend_match_setup(%L, %L::jsonb, %L::jsonb)$$, pg_temp.v('away'),
  tests.xi_json(pg_temp.v('away'), false), tests.xi_json(pg_temp.v('away'), true)), 'INVALID_TRANSITION');

-- ── our_team_side = away: away_xi is ours (player ids), home_xi the opposition (names); plain arrays accepted ──
select tests.expect_error(pg_temp.sm('away', tests.xi_json(pg_temp.v('away'), true), tests.xi_json(pg_temp.v('away'), false)), 'INVALID_INPUT');
select lives_ok(pg_temp.sm('away', tests.xi_json(pg_temp.v('away'), false) -> 'players', tests.xi_json(pg_temp.v('away'), true) -> 'players', 'away', 'field'),
  'start_match_maps_our_side_away');
select tests.clear_authentication();
select is((select count(*) from public.match_players where match_id = pg_temp.v('away') and side = 'away' and player_id is not null), 11::bigint, 'away_side_is_ours');
select tests.authenticate_as_persona('other_scorer');
-- away won the toss and fielded: home bats first
select isnt(public.start_innings(pg_temp.v('away'), 1, tests.match_player_id(pg_temp.v('away'), 'home', 1),
  tests.match_player_id(pg_temp.v('away'), 'home', 2), tests.match_player_id(pg_temp.v('away'), 'away', 11)), null, 'toss_field_means_other_side_bats');
select tests.clear_authentication();

-- ── Professional mode needs the feature ──
update public.club_entitlements set features = features - 'professional_scoring';
select tests.authenticate_as_persona('scorer');
select public.acquire_scoring_lock(pg_temp.v('pro'), pg_temp.v('s1'));
select throws_ok(pg_temp.sm('pro', tests.xi_json(pg_temp.v('pro'), true), tests.xi_json(pg_temp.v('pro'), false)),
  'P0001', 'FEATURE_DISABLED', 'professional_mode_requires_feature');
select tests.clear_authentication();
update public.club_entitlements set features = features || '{"professional_scoring": true}';
select tests.authenticate_as_persona('scorer');
select lives_ok(pg_temp.sm('pro', tests.xi_json(pg_temp.v('pro'), true), tests.xi_json(pg_temp.v('pro'), false)), 'professional_mode_with_feature');

-- ── Suspended club ──
select public.acquire_scoring_lock(pg_temp.v('susp'), pg_temp.v('s1'));
select tests.clear_authentication();
update public.club_entitlements set billing_status = 'suspended';
select tests.authenticate_as_persona('scorer');
select throws_ok(pg_temp.sm('susp', tests.xi_json(pg_temp.v('susp'), true), tests.xi_json(pg_temp.v('susp'), false)),
  'P0001', 'CLUB_SUSPENDED', 'start_match_blocked_when_suspended');
select tests.expect_error(format($$select public.start_innings(%L, 3, gen_random_uuid(), gen_random_uuid(), gen_random_uuid())$$, pg_temp.v('m')), 'CLUB_SUSPENDED');
select lives_ok(format($$select public.release_scoring_lock(%L, %L)$$, pg_temp.v('susp'), pg_temp.v('s1')), 'release_allowed_when_suspended');
select tests.clear_authentication();
update public.club_entitlements set billing_status = 'active';

-- ── No direct writes ──
select tests.authenticate_as_persona('scorer');
select throws_ok(format($$insert into public.match_players (match_id, side, display_name) values (%L, 'away', 'X')$$, pg_temp.v('susp')), '42501', null, 'no_direct_match_players_insert');
select throws_ok(format($$update public.matches set status = 'in_progress' where id = %L$$, pg_temp.v('susp')), '42501', null, 'no_direct_status_update');
select tests.clear_authentication();

select * from finish();
rollback;
