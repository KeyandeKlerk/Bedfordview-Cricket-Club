-- Deferred minors parts 2 and 3 (20261204000600 / 000700): cricket integrity, scoring edge cases, stats views.
begin;
select plan(46);

select tests.make_persona('scorer');
select tests.make_persona('other_scorer');
select tests.make_persona('admin');
select tests.make_persona('player');

create temp table t (k text primary key, v uuid);
grant select, insert, update on t to anon, authenticated;
create function pg_temp.v(key text) returns uuid language sql stable as $$ select v from t where k = key $$;
grant execute on function pg_temp.v(text) to anon, authenticated;

-- ══ Pure phase function ═══════════════════════════════════════════════════════════════════════════
select is((select array_agg(private.over_phase(o, 20) order by o) from unnest(array[0, 5, 6, 14, 15, 19]) o),
  array['powerplay','powerplay','middle','middle','death','death'], 'phase_boundaries_20_overs_unchanged');
select is((select array_agg(private.over_phase(o, 50) order by o) from unnest(array[0, 14, 15, 37, 38, 49]) o),
  array['powerplay','powerplay','middle','middle','death','death'], 'phase_boundaries_scale_to_50_overs');
select is(private.over_phase(0, 1), 'powerplay', 'phase_one_over_innings');

-- ══ Seeded completed matches (two, for matchup keys) ══════════════════════════════════════════════
insert into t values ('m1', tests.seed_match());
insert into t values ('m2', tests.seed_match());
create function pg_temp.mp(key text, side text, n int) returns uuid language sql stable as $$
  select tests.match_player_id(pg_temp.v(key), side::public.team_side, n) $$;
grant execute on function pg_temp.mp(text, text, int) to anon, authenticated;

-- anon cannot read matches.created_by; the column set is pinned
select tests.authenticate_as_anon();
select throws_ok($$select created_by from public.matches$$, '42501', null, 'anon_cannot_read_matches_created_by');
select throws_ok($$select * from public.matches$$, '42501', null, 'anon_select_star_on_matches_denied');
select lives_ok($$select id, match_date, status, availability_window_id from public.matches limit 1$$, 'anon_reads_explicit_match_columns');
select tests.clear_authentication();
select is((select array_agg(a.attname::text order by a.attname::text) from pg_attribute a
            where a.attrelid = 'public.matches'::regclass and a.attnum > 0 and not a.attisdropped
              and has_column_privilege('anon', a.attrelid, a.attnum, 'select')) @> array['id', 'status', 'result_text'], true, 'anon_match_columns_include_public_fields');
select is((select count(*) from pg_attribute a
            where a.attrelid = 'public.matches'::regclass and a.attnum > 0 and not a.attisdropped
              and a.attname = 'created_by' and has_column_privilege('anon', a.attrelid, a.attnum, 'select')), 0::bigint,
  'anon_match_columns_exclude_created_by');
select is(has_column_privilege('authenticated', 'public.matches', 'created_by', 'select'), true, 'authenticated_still_reads_created_by');

-- ball player references must belong to the ball's match
insert into public.match_players (id, match_id, side, display_name)
  values ('00000000-0000-0000-0000-0000000000d1', (select v from t where k = 'm2'), 'away', 'Stray');
select throws_ok(format($$update public.ball_events set bowler_id = %L where id = (select id from public.ball_events where match_id = %L order by innings_id, sequence_number limit 1)$$,
  '00000000-0000-0000-0000-0000000000d1', (select v from t where k = 'm1')), 'P0001', 'INVALID_BALL', 'ball_bowler_from_other_match_rejected');
select throws_ok(format($$update public.ball_events set fielder_id = %L where id = (select id from public.ball_events where match_id = %L order by innings_id, sequence_number limit 1)$$,
  '00000000-0000-0000-0000-0000000000d1', (select v from t where k = 'm1')), 'P0001', 'INVALID_BALL', 'ball_fielder_from_other_match_rejected');
select lives_ok(format($$update public.ball_events set fielder_id = %L where id = (select id from public.ball_events where match_id = %L order by innings_id, sequence_number limit 1)$$,
  pg_temp.mp('m1', 'away', 3), (select v from t where k = 'm1')), 'ball_fielder_from_same_match_ok');

-- consistency CHECKs
select throws_ok(format($$update public.ball_events set extras_type = 'wide', extras_runs = 0 where id = (select id from public.ball_events where match_id = %L and runs_off_bat = 0 and extras_type is null and dismissal_type is null order by innings_id, sequence_number limit 1)$$,
  (select v from t where k = 'm1')), '23514',
  'new row for relation "ball_events" violates check constraint "ball_wide_noball_min_extras"', 'wide_needs_extras_runs');
select throws_ok(format($$update public.ball_events set extras_type = 'no_ball', extras_runs = 0 where id = (select id from public.ball_events where match_id = %L and runs_off_bat = 0 and extras_type is null and dismissal_type is null order by innings_id, sequence_number limit 1)$$,
  (select v from t where k = 'm1')), '23514',
  'new row for relation "ball_events" violates check constraint "ball_wide_noball_min_extras"', 'no_ball_needs_extras_runs');
select throws_ok(format($$update public.ball_events set extras_type = 'bye', extras_runs = 1 where id = (select id from public.ball_events where match_id = %L and runs_off_bat = 1 and extras_type is null order by innings_id, sequence_number limit 1)$$,
  (select v from t where k = 'm1')), '23514',
  'new row for relation "ball_events" violates check constraint "ball_bye_legbye_no_bat_runs"', 'bye_cannot_have_bat_runs');
select is((select count(*) from pg_constraint where conname in ('ball_wide_noball_min_extras', 'ball_bye_legbye_no_bat_runs') and convalidated), 2::bigint,
  'new_ball_checks_are_validated');

-- ══ Stats views ═══════════════════════════════════════════════════════════════════════════════════
-- partnerships are per wicket: innings 1 has stands for wickets 1, 2, 3 (and a second stand during wicket 3)
select is((select array_agg(wicket_number order by wicket_number, player1_name) from public.partnership_stats
            where innings_id = (select id from public.innings where match_id = pg_temp.v('m1') and innings_number = 1)),
  array[1, 2, 3, 3], 'partnerships_keyed_by_wicket_number');

-- opposition bowlers with the same name from different clubs are separate rows
update public.match_players set player_id = tests.squad_player(pg_temp.v('m1'), 1), display_name = null
 where id = pg_temp.mp('m2', 'home', 1);
select is((select count(*) from public.batter_bowler_matchups
            where batter_player_id = tests.squad_player(pg_temp.v('m1'), 1) and bowler_name = 'Opp 11'),
  2::bigint, 'same_name_opposition_bowlers_not_merged_across_clubs');
select is((select count(distinct opponent_id) from public.batter_bowler_matchups
            where batter_player_id = tests.squad_player(pg_temp.v('m1'), 1) and bowler_name = 'Opp 11'),
  2::bigint, 'matchup_rows_carry_opponent_id');
select is((select count(*) from public.batter_bowler_matchups where bowler_player_id is not null and opponent_id is not null),
  0::bigint, 'club_bowler_rows_have_no_opponent_id');

-- over consistency counts only complete single-bowler overs
select is((select array_agg(row(overs, runs_total, runs_sq_total)::text order by runs_total) from public.bowler_over_consistency
            where player_id in (tests.squad_player(pg_temp.v('m1'), 10), tests.squad_player(pg_temp.v('m1'), 11))),
  array['(1,0,0)', '(1,1,1)'], 'over_consistency_full_overs_before_split');
update public.ball_events set bowler_id = pg_temp.mp('m1', 'home', 10)
 where innings_id = (select id from public.innings where match_id = pg_temp.v('m1') and innings_number = 2) and sequence_number = 7;
select is((select array_agg(row(overs, runs_total, runs_sq_total)::text order by runs_total) from public.bowler_over_consistency
            where player_id in (tests.squad_player(pg_temp.v('m1'), 10), tests.squad_player(pg_temp.v('m1'), 11))),
  array['(1,0,0)'], 'over_consistency_ignores_over_split_between_bowlers');

-- public_player_names: archived players only while they have match history
update public.players set archived_at = now() where id in (tests.squad_player(pg_temp.v('m1'), 12), tests.squad_player(pg_temp.v('m1'), 1));
select is((select count(*) from public.public_player_names where id = tests.squad_player(pg_temp.v('m1'), 12)), 0::bigint,
  'archived_player_without_matches_not_listed');
select is((select count(*) from public.public_player_names where id = tests.squad_player(pg_temp.v('m1'), 1)), 1::bigint,
  'archived_player_with_matches_still_listed');

-- list_scorers labels
select tests.authenticate_as_persona('admin');
select is((select display_name from public.list_scorers() where user_id = tests.user_id('other_scorer')),
  'Scorer (other_scorer)', 'list_scorers_labels_profileless_scorer_by_email_local_part');
select is((select count(distinct display_name) from public.list_scorers()), (select count(*) from public.list_scorers()),
  'list_scorers_labels_are_distinct');
select tests.clear_authentication();

-- ══ Scoring scenarios ═════════════════════════════════════════════════════════════════════════════
-- lms / nolms: XI of 3, away chases 5 with one boundary-six ball. last man stands: 3 wickets in hand.
insert into t values ('lms', tests.seed_upcoming_match(3)), ('nolms', tests.seed_upcoming_match(3)),
  ('test', tests.seed_upcoming_match(3)), ('nb', tests.seed_upcoming_match(11)), ('nofh', tests.seed_upcoming_match(11)),
  ('dup', tests.seed_upcoming_match(3)), ('dup2', tests.seed_upcoming_match(3)), ('lo', tests.seed_upcoming_match(3)), ('race', tests.seed_upcoming_match(11)),
  ('sess', '00000000-0000-0000-0000-000000000240');
update public.matches set last_man_stands = true where id = pg_temp.v('lms');
update public.matches set last_man_stands = false where id = pg_temp.v('nolms');
update public.matches set match_format = 'test' where id = pg_temp.v('test');
update public.matches set free_hit_on_no_ball = false where id = pg_temp.v('nofh');
update public.club_entitlements set features = features - 'professional_scoring';

create function pg_temp.p(key text, side text, n int) returns uuid language sql stable as $$
  select tests.match_player_id(pg_temp.v(key), case side when 'h' then 'home' else 'away' end::public.team_side, n) $$;
create function pg_temp.setup(key text) returns void language plpgsql volatile as $$
begin
  perform public.acquire_scoring_lock(pg_temp.v(key), pg_temp.v('sess'));
  perform public.start_match(pg_temp.v(key), tests.xi_json(pg_temp.v(key), true), tests.xi_json(pg_temp.v(key), false), 'home', 'bat');
end $$;
-- Starts innings n for key batted by side ('h'/'a') and stores it as key_in; the fielding side's last man bowls.
create function pg_temp.inn(key text, n int, bat text) returns uuid language plpgsql volatile as $$
declare
  fld text := case bat when 'h' then 'a' else 'h' end;
  iid uuid;
begin
  iid := public.start_innings(pg_temp.v(key), n, pg_temp.p(key, bat, 1), pg_temp.p(key, bat, 2),
    pg_temp.p(key, fld, (select xi_size from public.matches where id = pg_temp.v(key))));
  insert into t values (key || '_i' || n, iid) on conflict (k) do update set v = excluded.v;
  return iid;
end $$;
create function pg_temp.ball(key text, n int, bat text, patch jsonb default '{}') returns public.ball_events language sql volatile as $$
  select public.record_ball(jsonb_build_object('id', gen_random_uuid(), 'innings_id', pg_temp.v(key || '_i' || n),
    'batter_id', pg_temp.p(key, bat, 1), 'non_striker_id', pg_temp.p(key, bat, 2),
    'bowler_id', pg_temp.p(key, case bat when 'h' then 'a' else 'h' end, (select xi_size from public.matches where id = pg_temp.v(key)))) || patch,
    (select coalesce(max(sequence_number), 0) + 1 from public.ball_events where innings_id = pg_temp.v(key || '_i' || n)),
    pg_temp.v('sess'))
$$;
create function pg_temp.st(key text, n int) returns jsonb language sql stable security definer as $$
  select private.innings_state(pg_temp.v(key || '_i' || n)) $$;
create function pg_temp.err(sql text) returns text language plpgsql volatile as $$
begin execute sql; return 'ok';
exception when others then return sqlerrm; end $$;
grant execute on all functions in schema pg_temp to anon, authenticated;

-- last-man-stands margin: the chasing side wins "by 3 wickets" with LMS (side of 3, no wicket down), "by 2" without
select tests.authenticate_as_persona('scorer');
select pg_temp.setup('lms');
select pg_temp.setup('nolms');
select pg_temp.inn('lms', 1, 'h'); select pg_temp.ball('lms', 1, 'h', '{"runs_off_bat":5}');
select public.end_innings(pg_temp.v('lms_i1'), 'done', pg_temp.v('sess'));
select pg_temp.inn('lms', 2, 'a'); select pg_temp.ball('lms', 2, 'a', '{"runs_off_bat":6,"is_boundary_six":true}');
select public.end_innings(pg_temp.v('lms_i2'), 'chased', pg_temp.v('sess'));
select public.complete_match(pg_temp.v('lms'), pg_temp.v('sess'));
select pg_temp.inn('nolms', 1, 'h'); select pg_temp.ball('nolms', 1, 'h', '{"runs_off_bat":5}');
select public.end_innings(pg_temp.v('nolms_i1'), 'done', pg_temp.v('sess'));
select pg_temp.inn('nolms', 2, 'a'); select pg_temp.ball('nolms', 2, 'a', '{"runs_off_bat":6,"is_boundary_six":true}');
select public.end_innings(pg_temp.v('nolms_i2'), 'chased', pg_temp.v('sess'));
select public.complete_match(pg_temp.v('nolms'), pg_temp.v('sess'));
select tests.clear_authentication();
select is((select row(winning_side, margin_wickets)::text from public.matches where id = pg_temp.v('lms')), '(away,3)', 'last_man_stands_margin_counts_every_wicket_in_hand');
select is((select row(winning_side, margin_wickets)::text from public.matches where id = pg_temp.v('nolms')), '(away,2)', 'without_last_man_stands_margin_is_side_minus_one');

-- limited overs: no third innings; out-of-order innings refused
select tests.authenticate_as_persona('scorer');
select pg_temp.setup('dup');
select is(pg_temp.err(format($$select public.start_innings(%L, 2, %L, %L, %L)$$, pg_temp.v('dup'),
  pg_temp.p('dup', 'a', 1), pg_temp.p('dup', 'a', 2), pg_temp.p('dup', 'h', 3))), 'INVALID_INPUT', 'innings_two_before_one_refused');
select pg_temp.setup('lo');
select pg_temp.inn('lo', 1, 'h'); select pg_temp.ball('lo', 1, 'h');
select public.end_innings(pg_temp.v('lo_i1'), 'done', pg_temp.v('sess'));
select pg_temp.inn('lo', 2, 'a'); select pg_temp.ball('lo', 2, 'a');
select public.end_innings(pg_temp.v('lo_i2'), 'done', pg_temp.v('sess'));
select is(pg_temp.err(format($$select public.start_innings(%L, 3, %L, %L, %L)$$, pg_temp.v('lo'),
  pg_temp.p('lo', 'h', 1), pg_temp.p('lo', 'h', 2), pg_temp.p('lo', 'a', 3))), 'INVALID_TRANSITION', 'limited_overs_has_no_third_innings');

-- duplicate player ids differing only in letter case are INVALID_INPUT, not a raw unique violation
select public.acquire_scoring_lock(pg_temp.v('dup2'), pg_temp.v('sess'));
select is(pg_temp.err(format($$select public.start_match(%L, %L::jsonb, %L::jsonb, 'home', 'bat')$$, pg_temp.v('dup2'),
  jsonb_set(tests.xi_json(pg_temp.v('dup2'), true), '{players,1,player_id}', to_jsonb(upper(tests.xi_json(pg_temp.v('dup2'), true) -> 'players' -> 0 ->> 'player_id')))::text,
  tests.xi_json(pg_temp.v('dup2'), false)::text)), 'INVALID_INPUT', 'case_variant_duplicate_player_id_is_invalid_input');

-- follow-on (test match, 4 innings): home 5, away 2 and follow on, then innings 4 must be home
select pg_temp.setup('test');
select pg_temp.inn('test', 1, 'h'); select pg_temp.ball('test', 1, 'h', '{"runs_off_bat":5}');
select public.end_innings(pg_temp.v('test_i1'), 'done', pg_temp.v('sess'));
select pg_temp.inn('test', 2, 'a'); select pg_temp.ball('test', 2, 'a', '{"runs_off_bat":2}');
select public.end_innings(pg_temp.v('test_i2'), 'done', pg_temp.v('sess'));
select lives_ok($$select pg_temp.inn('test', 3, 'a')$$, 'follow_on_same_side_may_bat_third');
select pg_temp.ball('test', 3, 'a', '{"runs_off_bat":1}');
select public.end_innings(pg_temp.v('test_i3'), 'done', pg_temp.v('sess'));
select is(pg_temp.err(format($$select public.start_innings(%L, 4, %L, %L, %L)$$, pg_temp.v('test'),
  pg_temp.p('test', 'a', 1), pg_temp.p('test', 'a', 2), pg_temp.p('test', 'h', 3))), 'INVALID_INPUT', 'fourth_innings_not_batted_by_third_innings_side');
select lives_ok($$select pg_temp.inn('test', 4, 'h')$$, 'fourth_innings_batted_by_other_side');
select is(pg_temp.err(format($$select public.start_innings(%L, 5, %L, %L, %L)$$, pg_temp.v('test'),
  pg_temp.p('test', 'h', 1), pg_temp.p('test', 'h', 2), pg_temp.p('test', 'a', 3))), 'INVALID_TRANSITION', 'no_fifth_innings');

-- a no-ball as the first ball of an over: the over is not consumed, six legal balls follow, then the next over starts
select pg_temp.setup('nb');
select pg_temp.inn('nb', 1, 'h');
select pg_temp.ball('nb', 1, 'h', '{"extras_type":"no_ball","extras_runs":1}');
select is(((pg_temp.st('nb', 1) ->> 'legal_balls') || '/' || (pg_temp.st('nb', 1) ->> 'over_number') || '/' || (pg_temp.st('nb', 1) ->> 'ball_in_over')),
  '0/0/1', 'no_ball_first_ball_leaves_over_open');
select is((pg_temp.st('nb', 1) ->> 'free_hit')::boolean, true, 'free_hit_after_no_ball');
select pg_temp.ball('nb', 1, 'h', '{"extras_type":"wide","extras_runs":1}');
select is((pg_temp.st('nb', 1) ->> 'free_hit')::boolean, true, 'free_hit_survives_a_wide');
select pg_temp.ball('nb', 1, 'h');
select is((pg_temp.st('nb', 1) ->> 'free_hit')::boolean, false, 'free_hit_ends_after_the_next_legal_ball');
select pg_temp.ball('nb', 1, 'h');
select pg_temp.ball('nb', 1, 'h');
select pg_temp.ball('nb', 1, 'h');
select pg_temp.ball('nb', 1, 'h');
select pg_temp.ball('nb', 1, 'h');
select is(((pg_temp.st('nb', 1) ->> 'legal_balls') || '/' || (pg_temp.st('nb', 1) ->> 'over_number') || '/' || (pg_temp.st('nb', 1) ->> 'ball_in_over')),
  '6/1/0', 'six_legal_balls_after_a_leading_no_ball_complete_the_over');
select is((select over_number from public.ball_events where innings_id = pg_temp.v('nb_i1') and sequence_number = 1), 0, 'leading_no_ball_belongs_to_over_zero');
select is((select count(*) from public.ball_events where innings_id = pg_temp.v('nb_i1') and over_number = 0), 8::bigint,
  'over_zero_holds_the_no_ball_the_wide_and_six_legal_balls');

-- free-hit variants: disabled by the match setting; run out stays possible on a free hit
select pg_temp.setup('nofh');
select pg_temp.inn('nofh', 1, 'h');
select pg_temp.ball('nofh', 1, 'h', '{"extras_type":"no_ball","extras_runs":1}');
select is((pg_temp.st('nofh', 1) ->> 'free_hit')::boolean, false, 'no_free_hit_when_match_setting_off');
select lives_ok($$select pg_temp.ball('nofh', 1, 'h', '{"dismissal_type":"bowled"}'::jsonb || jsonb_build_object('dismissed_player_id', pg_temp.p('nofh', 'h', 1)))$$,
  'bowled_after_no_ball_allowed_without_free_hit');
select pg_temp.setup('race');
select pg_temp.inn('race', 1, 'h');
select pg_temp.ball('race', 1, 'h', '{"extras_type":"no_ball","extras_runs":1}');
select lives_ok($$select pg_temp.ball('race', 1, 'h', '{"dismissal_type":"run_out"}'::jsonb || jsonb_build_object('dismissed_player_id', pg_temp.p('race', 'h', 1), 'fielder_id', pg_temp.p('race', 'a', 2)))$$,
  'run_out_allowed_on_free_hit');

-- a (innings, sequence) collision (a concurrent writer took the slot) is SEQUENCE_CONFLICT, not "ball id already used"
select tests.clear_authentication();
create function tests.zz_race() returns trigger language plpgsql as $$
begin
  if new.id <> '00000000-0000-0000-0000-000000009999' then
    insert into public.ball_events (id, innings_id, match_id, sequence_number, over_number, ball_in_over, batter_id, non_striker_id, bowler_id)
    values ('00000000-0000-0000-0000-000000009999', new.innings_id, new.match_id, new.sequence_number, 0, 0,
            new.batter_id, new.non_striker_id, new.bowler_id);
  end if;
  return new;
end $$;
create trigger zz_race before insert on public.ball_events for each row execute function tests.zz_race();
select tests.authenticate_as_persona('scorer');
select is(pg_temp.err($$select pg_temp.ball('race', 1, 'h', jsonb_build_object('batter_id', pg_temp.p('race', 'h', 3)))$$), 'SEQUENCE_CONFLICT', 'sequence_unique_violation_maps_to_sequence_conflict');
select tests.clear_authentication();

select * from finish();
rollback;
