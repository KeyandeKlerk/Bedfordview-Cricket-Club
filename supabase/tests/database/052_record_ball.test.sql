begin;
select plan(82);

select tests.make_persona('scorer');
select tests.make_persona('other_scorer');

-- Fixtures: one match per scenario so each starts from an empty innings.
--   m   basics, sequence, idempotency, over/ball numbering, membership, crease
--   fh  free hit            bo  bowler rules (max 2 overs each)      oc  overs complete (override 1 over)
--   ao  all out (XI of 3)   lms last man stands (XI of 3)            pro Tier-2 feature
--   x   second match (cross-innings replay)
create temp table t (k text primary key, v uuid);
grant select, insert on t to anon, authenticated;
insert into t values ('m', tests.seed_upcoming_match(11)), ('fh', tests.seed_upcoming_match(11)),
  ('bo', tests.seed_upcoming_match(11)), ('oc', tests.seed_upcoming_match(11)),
  ('ao', tests.seed_upcoming_match(3)), ('lms', tests.seed_upcoming_match(3)),
  ('pro', tests.seed_upcoming_match(11)), ('x', tests.seed_upcoming_match(11)),
  ('s1', '00000000-0000-0000-0000-000000000052');
create function pg_temp.v(key text) returns uuid language sql stable as $$ select v from t where k = key $$;
grant execute on function pg_temp.v(text) to anon, authenticated;

update public.matches set max_overs_per_bowler = 2 where id = pg_temp.v('bo');
update public.matches set overs_per_innings = 2 where id = pg_temp.v('oc');
update public.matches set last_man_stands = false where id = pg_temp.v('ao');
update public.matches set last_man_stands = true where id = pg_temp.v('lms');
update public.club_entitlements set features = features - 'professional_scoring';

-- match_players id: side 'h' (batting, home) / 'a' (fielding, away), batting order n.
create function pg_temp.p(key text, side text, n int) returns uuid language sql stable as $$
  select tests.match_player_id(pg_temp.v(key), case side when 'h' then 'home' else 'away' end::public.team_side, n)
$$;
-- The fielding side's last man (batting order = xi_size): the default bowler.
create function pg_temp.last(key text) returns int language sql stable as $$
  select xi_size from public.matches where id = pg_temp.v(key)
$$;
-- Innings state read as the test owner (innings_state is not client-executable).
create function pg_temp.st(key text) returns jsonb language sql stable security definer as $$
  select private.innings_state(pg_temp.v(key || '_i'))
$$;
-- A ball payload for match key's innings: fresh id, home 1 facing home 2, away's last man bowling, plus patch.
create function pg_temp.b(key text, patch jsonb default '{}') returns jsonb language sql volatile as $$
  select jsonb_build_object('id', gen_random_uuid(), 'innings_id', pg_temp.v(key || '_i'),
    'batter_id', pg_temp.p(key, 'h', 1), 'non_striker_id', pg_temp.p(key, 'h', 2),
    'bowler_id', pg_temp.p(key, 'a', pg_temp.last(key))) || patch
$$;
create function pg_temp.next_seq(key text) returns int language sql stable as $$
  select coalesce(max(sequence_number), 0) + 1 from public.ball_events where innings_id = pg_temp.v(key || '_i')
$$;
create function pg_temp.rec(key text, patch jsonb default '{}') returns public.ball_events language sql volatile as $$
  select public.record_ball(pg_temp.b(key, patch), pg_temp.next_seq(key), pg_temp.v('s1'))
$$;
-- Records a ball and returns 'ok', or '<MESSAGE>:<reason>' (reason = DETAIL up to the first ':').
create function pg_temp.err(key text, patch jsonb default '{}') returns text language plpgsql volatile as $$
declare d text;
begin
  perform pg_temp.rec(key, patch);
  return 'ok';
exception when others then
  get stacked diagnostics d = pg_exception_detail;
  return sqlerrm || ':' || split_part(coalesce(d, ''), ':', 1);
end $$;
-- n dot balls bowled by away player bowler_n.
create function pg_temp.dots(key text, n int, bowler_n int default 11) returns void language plpgsql volatile as $$
begin
  for i in 1 .. n loop
    perform pg_temp.rec(key, jsonb_build_object('bowler_id', pg_temp.p(key, 'a', bowler_n)));
  end loop;
end $$;
create function pg_temp.setup(key text) returns void language plpgsql volatile as $$
begin
  perform public.acquire_scoring_lock(pg_temp.v(key), pg_temp.v('s1'));
  perform public.start_match(pg_temp.v(key), tests.xi_json(pg_temp.v(key), true), tests.xi_json(pg_temp.v(key), false), 'home', 'bat');
  insert into t values (key || '_i', public.start_innings(pg_temp.v(key), 1, pg_temp.p(key, 'h', 1), pg_temp.p(key, 'h', 2), pg_temp.p(key, 'a', pg_temp.last(key))));
end $$;
grant execute on all functions in schema pg_temp to anon, authenticated;

select tests.authenticate_as_persona('scorer');
select pg_temp.setup(k) from unnest(array['m', 'fh', 'bo', 'oc', 'ao', 'lms', 'pro', 'x']) k;
select tests.clear_authentication();
update public.innings set total_overs_override = 1 where id = pg_temp.v('oc_i');

-- ── Shape and lock clause ──
select ok(pg_get_functiondef('private.record_ball_impl(jsonb, int, uuid)'::regprocedure) ~* 'for update',
  'record_ball_locks_innings_for_update');
select ok(not has_function_privilege('anon', 'private.innings_state(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'private.innings_state(uuid)', 'execute'),
  'innings_state_not_client_executable');
select ok(not has_function_privilege('anon', 'public.record_ball(jsonb, int, uuid)', 'execute'), 'record_ball_not_anon');

select tests.authenticate_as_persona('scorer');

-- ── Sequence and over numbering (server-computed; client values ignored) ──
insert into t values ('b1', gen_random_uuid());
select is((select row(sequence_number, over_number, ball_in_over)::text from public.record_ball(
  pg_temp.b('m', jsonb_build_object('id', pg_temp.v('b1'), 'sequence_number', 99, 'over_number', 7, 'ball_in_over', 5, 'runs_off_bat', 1)),
  1, pg_temp.v('s1'))), '(1,0,0)', 'record_ball_assigns_sequence_and_over');
select is((select row(match_id, innings_id, runs_off_bat)::text from public.ball_events where id = pg_temp.v('b1')),
  row(pg_temp.v('m'), pg_temp.v('m_i'), 1)::text, 'record_ball_stores_match_and_runs');

-- ── Idempotent replay (Review Focus 2) ──
select is((select id from public.record_ball(pg_temp.b('m', jsonb_build_object('id', pg_temp.v('b1'), 'runs_off_bat', 4)),
  1, pg_temp.v('s1'))), pg_temp.v('b1'), 'replay_same_id_returns_existing');
select is((select count(*) from public.ball_events where id = pg_temp.v('b1')), 1::bigint, 'replay_does_not_reinsert');
select is((select runs_off_bat from public.ball_events where id = pg_temp.v('b1')), 1, 'replay_does_not_modify');
-- Stale sequence and a session that no longer holds the lock: replay still returns the stored row.
select is((select sequence_number from public.record_ball(pg_temp.b('m', jsonb_build_object('id', pg_temp.v('b1'))),
  57, gen_random_uuid())), 1, 'replay_ignores_sequence_and_lock');
-- Same id against another innings is a client bug.
select throws_ok(format($$select public.record_ball(%L::jsonb, 1, %L)$$,
  pg_temp.b('x', jsonb_build_object('id', pg_temp.v('b1'))), pg_temp.v('s1')), 'P0001', 'INVALID_INPUT', 'replay_id_in_other_innings_rejected');

-- ── Sequence conflicts (Review Focus 3) ──
select throws_ok(format($$select public.record_ball(%L::jsonb, 1, %L)$$, pg_temp.b('m'), pg_temp.v('s1')),
  'P0001', 'SEQUENCE_CONFLICT', 'stale_expected_sequence_conflict');
select throws_ok(format($$select public.record_ball(%L::jsonb, 5, %L)$$, pg_temp.b('m'), pg_temp.v('s1')),
  'P0001', 'SEQUENCE_CONFLICT', 'future_expected_sequence_conflict');
select is(pg_temp.err('m', '{}') , 'ok', 'next_sequence_accepted');
-- Two devices, different ball ids, same expected_sequence: one wins, the other gets SEQUENCE_CONFLICT.
select lives_ok(format($$select public.record_ball(%L::jsonb, 3, %L)$$, pg_temp.b('m'), pg_temp.v('s1')),
  'same_sequence_first_device_succeeds');
select throws_ok(format($$select public.record_ball(%L::jsonb, 3, %L)$$, pg_temp.b('m'), pg_temp.v('s1')),
  'P0001', 'SEQUENCE_CONFLICT', 'same_sequence_second_device_conflicts');
create function pg_temp.detail_of(sql text) returns text language plpgsql as $$
declare d text; begin execute sql; return null; exception when others then get stacked diagnostics d = pg_exception_detail; return d; end $$;
grant execute on function pg_temp.detail_of(text) to authenticated;
select ok(pg_temp.detail_of(format($$select public.record_ball(%L::jsonb, 3, %L)$$, pg_temp.b('m'), pg_temp.v('s1'))) ~ 'current max is 3',
  'sequence_conflict_detail_has_current_max');
select is((select count(*) from public.ball_events where innings_id = pg_temp.v('m_i')), 3::bigint, 'conflicts_insert_nothing');

-- ── Guards ──
select throws_ok(format($$select public.record_ball(%L::jsonb, 4, %L)$$, pg_temp.b('m'), gen_random_uuid()),
  'P0001', 'NOT_LOCK_HOLDER', 'wrong_session_rejected');
select tests.clear_authentication();
select tests.authenticate_as_persona('other_scorer');
select throws_ok(format($$select public.record_ball(%L::jsonb, 4, %L)$$, pg_temp.b('m'), pg_temp.v('s1')),
  'P0001', 'NOT_LOCK_HOLDER', 'non_holder_rejected');
select tests.clear_authentication();
select tests.make_persona('coach');
select tests.authenticate_as_persona('coach');
select tests.expect_error(format($$select public.record_ball(%L::jsonb, 4, %L)$$, pg_temp.b('m'), pg_temp.v('s1')), 'FORBIDDEN');
select tests.clear_authentication();
select tests.authenticate_as_persona('scorer');
select tests.expect_error(format($$select public.record_ball(%L::jsonb, 1, %L)$$,
  pg_temp.b('m', jsonb_build_object('innings_id', gen_random_uuid())), pg_temp.v('s1')), 'NOT_FOUND');
select tests.expect_error(format($$select public.record_ball(%L::jsonb, 4, %L)$$, pg_temp.b('m') - 'id', pg_temp.v('s1')), 'INVALID_INPUT');
select tests.expect_error(format($$select public.record_ball(%L::jsonb, 4, %L)$$, pg_temp.b('m', '{"id": "nope"}'), pg_temp.v('s1')), 'INVALID_INPUT');
select tests.expect_error(format($$select public.record_ball(%L::jsonb, 4, %L)$$, pg_temp.b('m', '{"extras_type": "beamer"}'), pg_temp.v('s1')), 'INVALID_INPUT');
select tests.expect_error(format($$select public.record_ball(%L::jsonb, 4, null)$$, pg_temp.b('m')), 'INVALID_INPUT');

-- ── Over numbering: wides/no-balls, penalties ──
select pg_temp.dots('m', 3);  -- 6 legal balls: over 0 complete
select is((select row(over_number, ball_in_over)::text from pg_temp.rec('m', jsonb_build_object('extras_type', 'wide', 'extras_runs', 1,
  'bowler_id', pg_temp.p('m', 'a', 10)))), '(1,0)', 'wide_first_ball_of_over_not_legal');
select is((select row(over_number, ball_in_over)::text from pg_temp.rec('m', jsonb_build_object('bowler_id', pg_temp.p('m', 'a', 10)))),
  '(1,1)', 'ball_after_wide_same_over_next_slot');
select is((pg_temp.st('m') ->> 'legal_balls')::int, 7, 'wide_not_counted_as_legal');
select is((select row(over_number, ball_in_over, is_non_delivery)::text from pg_temp.rec('m', jsonb_build_object('extras_type', 'penalty',
  'extras_runs', 5, 'is_non_delivery', true, 'penalty_reason', 'ball hit helmet', 'bowler_id', pg_temp.p('m', 'a', 10)))),
  '(1,2,t)', 'penalty_takes_next_slot_index');
select is((select row(over_number, ball_in_over)::text from pg_temp.rec('m', jsonb_build_object('bowler_id', pg_temp.p('m', 'a', 10)))),
  '(1,2)', 'penalty_does_not_consume_ball');
select is((pg_temp.st('m') ->> 'legal_balls')::int, 8, 'penalty_not_counted_as_legal');
select is(pg_temp.err('m', jsonb_build_object('extras_type', 'penalty', 'extras_runs', 5, 'bowler_id', pg_temp.p('m', 'a', 10))),
  'INVALID_BALL:non_delivery_mismatch', 'penalty_must_be_non_delivery');
select is(pg_temp.err('m', jsonb_build_object('is_non_delivery', true, 'runs_off_bat', 1, 'bowler_id', pg_temp.p('m', 'a', 10))),
  'INVALID_BALL:non_delivery_mismatch', 'non_delivery_needs_penalty_or_retirement');

-- ── Wide / no-ball / bye dismissal restrictions ──
select is(pg_temp.err('m', jsonb_build_object('extras_type', 'wide', 'extras_runs', 1, 'bowler_id', pg_temp.p('m', 'a', 10),
  'dismissal_type', 'bowled', 'dismissed_player_id', pg_temp.p('m', 'h', 1))), 'INVALID_BALL:wide_dismissal', 'wide_bowled_rejected');
select is(pg_temp.err('m', jsonb_build_object('extras_type', 'no_ball', 'extras_runs', 1, 'bowler_id', pg_temp.p('m', 'a', 10),
  'dismissal_type', 'stumped', 'dismissed_player_id', pg_temp.p('m', 'h', 1), 'fielder_id', pg_temp.p('m', 'a', 2))),
  'INVALID_BALL:no_ball_dismissal', 'no_ball_stumped_rejected');
select is(pg_temp.err('m', jsonb_build_object('extras_type', 'leg_bye', 'extras_runs', 1, 'bowler_id', pg_temp.p('m', 'a', 10),
  'dismissal_type', 'lbw', 'dismissed_player_id', pg_temp.p('m', 'h', 1))), 'INVALID_BALL:bye_dismissal', 'leg_bye_lbw_rejected');
-- Other table CHECKs surface as INVALID_BALL too, naming the constraint.
select is(pg_temp.err('m', jsonb_build_object('runs_off_bat', 3, 'is_boundary_four', true, 'bowler_id', pg_temp.p('m', 'a', 10))),
  'INVALID_BALL:constraint', 'check_violation_maps_to_invalid_ball');

-- ── Who is on the field ──
select is(pg_temp.err('m', jsonb_build_object('batter_id', pg_temp.p('m', 'a', 1), 'bowler_id', pg_temp.p('m', 'a', 10))),
  'INVALID_BALL:batter_not_batting_side', 'batter_from_fielding_side_rejected');
select is(pg_temp.err('m', jsonb_build_object('non_striker_id', pg_temp.p('x', 'h', 3), 'bowler_id', pg_temp.p('m', 'a', 10))),
  'INVALID_BALL:batter_not_batting_side', 'non_striker_from_other_match_rejected');
select is(pg_temp.err('m', jsonb_build_object('bowler_id', pg_temp.p('m', 'h', 5))),
  'INVALID_BALL:bowler_not_fielding_side', 'bowler_from_batting_side_rejected');
select is(pg_temp.err('m', jsonb_build_object('bowler_id', pg_temp.p('m', 'a', 10), 'dismissal_type', 'caught',
  'dismissed_player_id', pg_temp.p('m', 'h', 1), 'fielder_id', pg_temp.p('m', 'h', 4))),
  'INVALID_BALL:fielder_not_fielding_side', 'fielder_from_batting_side_rejected');
select is(pg_temp.err('m', jsonb_build_object('non_striker_id', pg_temp.p('m', 'h', 1), 'bowler_id', pg_temp.p('m', 'a', 10))),
  'INVALID_BALL:batters_not_distinct', 'batter_equals_non_striker_rejected');

-- ── Dismissed player must be at the crease ──
select is(pg_temp.err('m', jsonb_build_object('bowler_id', pg_temp.p('m', 'a', 10), 'dismissal_type', 'caught',
  'dismissed_player_id', pg_temp.p('m', 'h', 3), 'fielder_id', pg_temp.p('m', 'a', 2))),
  'INVALID_BALL:dismissed_not_at_crease', 'dismissed_player_must_be_at_crease');
select is(pg_temp.err('m', jsonb_build_object('bowler_id', pg_temp.p('m', 'a', 10), 'dismissal_type', 'bowled',
  'dismissed_player_id', pg_temp.p('m', 'h', 2))), 'INVALID_BALL:dismissed_not_at_crease', 'non_striker_cannot_be_bowled');
select is(pg_temp.err('m', jsonb_build_object('bowler_id', pg_temp.p('m', 'a', 10), 'dismissal_type', 'run_out',
  'dismissed_player_id', pg_temp.p('m', 'h', 2), 'fielder_id', pg_temp.p('m', 'a', 2))), 'ok', 'non_striker_run_out_accepted');
-- home 2 is out: they cannot come back to the crease.
select is(pg_temp.err('m', jsonb_build_object('non_striker_id', pg_temp.p('m', 'h', 2), 'bowler_id', pg_temp.p('m', 'a', 10))),
  'INVALID_BALL:batter_already_out', 'dismissed_batter_cannot_return');
-- retired hurt is not out: the batter may return.
select is(pg_temp.err('m', jsonb_build_object('non_striker_id', pg_temp.p('m', 'h', 3), 'bowler_id', pg_temp.p('m', 'a', 10),
  'is_non_delivery', true, 'dismissal_type', 'retired_hurt', 'dismissed_player_id', pg_temp.p('m', 'h', 3))), 'ok', 'retired_hurt_recorded');
select is(pg_temp.err('m', jsonb_build_object('non_striker_id', pg_temp.p('m', 'h', 3), 'bowler_id', pg_temp.p('m', 'a', 10))),
  'ok', 'retired_hurt_batter_may_return');
select is((pg_temp.st('m') ->> 'team_wickets')::int, 1, 'retired_hurt_not_a_team_wicket');

-- ── Free hit ──
select pg_temp.rec('fh', '{"extras_type": "no_ball", "extras_runs": 1}');
select ok((pg_temp.st('fh') ->> 'free_hit')::boolean, 'no_ball_sets_free_hit');
select is(pg_temp.err('fh', jsonb_build_object('dismissal_type', 'caught', 'dismissed_player_id', pg_temp.p('fh', 'h', 1),
  'fielder_id', pg_temp.p('fh', 'a', 2))), 'INVALID_BALL:free_hit_dismissal', 'free_hit_caught_rejected');
select is(pg_temp.err('fh', jsonb_build_object('dismissal_type', 'hit_wicket', 'dismissed_player_id', pg_temp.p('fh', 'h', 1))),
  'INVALID_BALL:free_hit_dismissal', 'free_hit_hit_wicket_rejected');
select pg_temp.rec('fh', '{"extras_type": "wide", "extras_runs": 1}');
select is(pg_temp.err('fh', jsonb_build_object('dismissal_type', 'bowled', 'dismissed_player_id', pg_temp.p('fh', 'h', 1))),
  'INVALID_BALL:free_hit_dismissal', 'free_hit_persists_through_wide');
select is(pg_temp.err('fh', jsonb_build_object('dismissal_type', 'run_out', 'dismissed_player_id', pg_temp.p('fh', 'h', 1),
  'fielder_id', pg_temp.p('fh', 'a', 2))), 'ok', 'free_hit_run_out_allowed');
select ok(not (pg_temp.st('fh') ->> 'free_hit')::boolean, 'legal_ball_clears_free_hit');
select is(pg_temp.err('fh', jsonb_build_object('batter_id', pg_temp.p('fh', 'h', 3), 'dismissal_type', 'bowled',
  'dismissed_player_id', pg_temp.p('fh', 'h', 3))), 'ok', 'bowled_allowed_after_free_hit');

-- ── Bowler rules (max 2 overs) ──
select pg_temp.dots('bo', 6, 11);
select is(pg_temp.err('bo', jsonb_build_object('bowler_id', pg_temp.p('bo', 'a', 11))),
  'INVALID_BALL:bowler_consecutive_overs', 'consecutive_over_same_bowler');
select pg_temp.dots('bo', 6, 10);
select pg_temp.dots('bo', 6, 11);
select pg_temp.dots('bo', 6, 10);
select is(pg_temp.err('bo', jsonb_build_object('bowler_id', pg_temp.p('bo', 'a', 11))),
  'INVALID_BALL:bowler_over_limit', 'bowler_over_limit');
select is((pg_temp.st('bo') -> 'bowler_overs' ->> pg_temp.p('bo', 'a', 11)::text)::int, 2, 'innings_state_bowler_overs');
-- A mid-over change: away 9 finishes an over away 8 started; both have then bowled that over.
select pg_temp.dots('bo', 3, 8);
select is(pg_temp.err('bo', jsonb_build_object('bowler_id', pg_temp.p('bo', 'a', 9))), 'ok', 'mid_over_bowler_change_allowed');
select pg_temp.dots('bo', 2, 9);
select is(pg_temp.err('bo', jsonb_build_object('bowler_id', pg_temp.p('bo', 'a', 8))),
  'INVALID_BALL:bowler_consecutive_overs', 'part_over_counts_as_previous_over');
-- Non-deliveries need no bowling checks.
select is(pg_temp.err('bo', jsonb_build_object('bowler_id', pg_temp.p('bo', 'a', 11), 'extras_type', 'penalty', 'extras_runs', 5,
  'is_non_delivery', true)), 'ok', 'penalty_skips_bowler_checks');

-- ── Innings complete ──
select pg_temp.dots('oc', 6);
select is(pg_temp.err('oc', jsonb_build_object('bowler_id', pg_temp.p('oc', 'a', 10))), 'INVALID_BALL:overs_complete', 'overs_complete_rejected');
-- MCC Law 41: penalty runs may still be awarded after the final ball; retirements may not be recorded.
select is(pg_temp.err('oc', jsonb_build_object('bowler_id', pg_temp.p('oc', 'a', 10), 'extras_type', 'penalty', 'extras_runs', 5,
  'is_non_delivery', true)), 'ok', 'penalty_after_overs_complete_accepted');
select is(pg_temp.err('oc', jsonb_build_object('bowler_id', pg_temp.p('oc', 'a', 10), 'is_non_delivery', true,
  'dismissal_type', 'retired_out', 'dismissed_player_id', pg_temp.p('oc', 'h', 1))), 'INVALID_BALL:overs_complete', 'retirement_after_overs_complete_rejected');

-- XI of 3 without last man stands: all out after 2 wickets.
select pg_temp.rec('ao', jsonb_build_object('dismissal_type', 'bowled', 'dismissed_player_id', pg_temp.p('ao', 'h', 1)));
select pg_temp.rec('ao', jsonb_build_object('batter_id', pg_temp.p('ao', 'h', 3), 'dismissal_type', 'bowled', 'dismissed_player_id', pg_temp.p('ao', 'h', 3)));
select is(pg_temp.err('ao', jsonb_build_object('batter_id', pg_temp.p('ao', 'h', 2), 'non_striker_id', pg_temp.p('ao', 'h', 3))),
  'INVALID_BALL:all_out', 'all_out_rejected');
select is(pg_temp.err('ao', jsonb_build_object('batter_id', pg_temp.p('ao', 'h', 2), 'non_striker_id', pg_temp.p('ao', 'h', 3),
  'extras_type', 'penalty', 'extras_runs', 5, 'is_non_delivery', true)), 'ok', 'penalty_after_all_out_accepted');
select is(pg_temp.err('ao', jsonb_build_object('batter_id', pg_temp.p('ao', 'h', 2), 'non_striker_id', pg_temp.p('ao', 'h', 3),
  'is_non_delivery', true, 'dismissal_type', 'retired_out', 'dismissed_player_id', pg_temp.p('ao', 'h', 2))),
  'INVALID_BALL:all_out', 'retirement_after_all_out_rejected');

-- Last man stands: the last batter bats on alone; non_striker_id names the departed partner (column is NOT NULL).
select pg_temp.rec('lms', jsonb_build_object('dismissal_type', 'bowled', 'dismissed_player_id', pg_temp.p('lms', 'h', 1)));
select pg_temp.rec('lms', jsonb_build_object('batter_id', pg_temp.p('lms', 'h', 3), 'dismissal_type', 'bowled', 'dismissed_player_id', pg_temp.p('lms', 'h', 3)));
select is(pg_temp.err('lms', jsonb_build_object('batter_id', pg_temp.p('lms', 'h', 2), 'non_striker_id', pg_temp.p('lms', 'h', 3))),
  'ok', 'last_man_stands_allows_tenth_wicket_partner_absent');
select is(pg_temp.err('lms', jsonb_build_object('batter_id', pg_temp.p('lms', 'h', 2), 'non_striker_id', pg_temp.p('lms', 'h', 3),
  'dismissal_type', 'run_out', 'dismissed_player_id', pg_temp.p('lms', 'h', 3), 'fielder_id', pg_temp.p('lms', 'a', 1))),
  'INVALID_BALL:batter_already_out', 'last_man_stands_placeholder_cannot_be_dismissed_again');
select is(pg_temp.err('lms', jsonb_build_object('batter_id', pg_temp.p('lms', 'h', 3), 'non_striker_id', pg_temp.p('lms', 'h', 2))),
  'INVALID_BALL:batter_already_out', 'last_man_stands_striker_must_be_not_out');
select pg_temp.rec('lms', jsonb_build_object('batter_id', pg_temp.p('lms', 'h', 2), 'non_striker_id', pg_temp.p('lms', 'h', 3),
  'dismissal_type', 'bowled', 'dismissed_player_id', pg_temp.p('lms', 'h', 2)));
select is(pg_temp.err('lms', jsonb_build_object('batter_id', pg_temp.p('lms', 'h', 2), 'non_striker_id', pg_temp.p('lms', 'h', 3))),
  'INVALID_BALL:all_out', 'last_man_stands_all_out_at_xi_size');

-- ── Tier 2 annotations need professional_scoring ──
select throws_ok(format($$select public.record_ball(%L::jsonb, 1, %L)$$, pg_temp.b('pro', '{"wagon_x": 0.5, "wagon_y": 0.1}'), pg_temp.v('s1')),
  'P0001', 'FEATURE_DISABLED', 'tier2_columns_require_feature');
select is(pg_temp.err('pro', '{"commentary": "Dot ball."}'), 'ok', 'commentary_is_not_tier2');
select tests.clear_authentication();
update public.club_entitlements set features = features || '{"professional_scoring": true}';
select tests.authenticate_as_persona('scorer');
select is(pg_temp.err('pro', '{"shot_type": "drive", "pitch_length": "full"}'), 'ok', 'tier2_columns_with_feature');
insert into t values ('t2', gen_random_uuid());
select is((select id from public.record_ball(pg_temp.b('pro', jsonb_build_object('id', pg_temp.v('t2'), 'wagon_x', 0.2, 'wagon_y', 0.3)),
  pg_temp.next_seq('pro'), pg_temp.v('s1'))), pg_temp.v('t2'), 'tier2_ball_recorded');
select tests.clear_authentication();
update public.club_entitlements set features = features - 'professional_scoring';
select tests.authenticate_as_persona('scorer');
-- Replay of an already-recorded annotated ball succeeds after the entitlement is removed.
select is((select row(id, wagon_x)::text from public.record_ball(pg_temp.b('pro', jsonb_build_object('id', pg_temp.v('t2'), 'wagon_x', 0.2, 'wagon_y', 0.3)),
  1, pg_temp.v('s1'))), row(pg_temp.v('t2'), 0.2::real)::text, 'tier2_replay_after_feature_removed');

-- ── Innings / club state ──
select tests.clear_authentication();
update public.innings set status = 'completed' where id = pg_temp.v('x_i');
select tests.authenticate_as_persona('scorer');
select throws_ok(format($$select public.record_ball(%L::jsonb, 1, %L)$$, pg_temp.b('x'), pg_temp.v('s1')),
  'P0001', 'INNINGS_NOT_IN_PROGRESS', 'completed_innings_rejected');
select tests.clear_authentication();
update public.club_entitlements set billing_status = 'suspended';
select tests.authenticate_as_persona('scorer');
select throws_ok(format($$select public.record_ball(%L::jsonb, %s, %L)$$, pg_temp.b('m'), pg_temp.next_seq('m'), pg_temp.v('s1')),
  'P0001', 'CLUB_SUSPENDED', 'suspended_club_rejected');
-- Replay is a read-only no-op: it still returns the stored row while suspended.
select is((select id from public.record_ball(pg_temp.b('m', jsonb_build_object('id', pg_temp.v('b1'))), 1, pg_temp.v('s1'))),
  pg_temp.v('b1'), 'replay_while_suspended_returns_row');
select tests.clear_authentication();
update public.club_entitlements set billing_status = 'active';

-- ── innings_state shape ──
select is((select array_agg(k order by k) from jsonb_object_keys(pg_temp.st('m')) k),
  array['ball_in_over', 'bowler_overs', 'current_over_bowler_ids', 'free_hit', 'innings_id', 'last_bowler_id', 'legal_balls', 'next_sequence',
        'out_player_ids', 'over_number', 'previous_over_bowler_ids', 'team_wickets'],
  'innings_state_keys');

-- No direct writes to ball_events.
select tests.authenticate_as_persona('scorer');
select throws_ok(format($$delete from public.ball_events where innings_id = %L$$, pg_temp.v('m_i')), '42501', null, 'no_direct_ball_delete');
select tests.clear_authentication();

select * from finish();
rollback;
