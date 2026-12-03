-- Free hit as a playing condition (20261204001000): competition default → fixture, scorer change before the first ball.
begin;
select plan(16);

select tests.make_persona('scorer');
select tests.make_persona('other_scorer');
select tests.make_persona('coach');

create temp table t (k text primary key, v uuid);
grant select, insert, update on t to anon, authenticated;
insert into t values ('m', tests.seed_upcoming_match(11)), ('s', gen_random_uuid()), ('s2', gen_random_uuid());
create function pg_temp.v(key text) returns uuid language sql stable as $$ select v from t where k = key $$;
create function pg_temp.fh() returns boolean language sql stable as
  $$ select free_hit_on_no_ball from public.matches where id = pg_temp.v('m') $$;
grant execute on function pg_temp.v(text), pg_temp.fh() to authenticated;

-- ── competition default → new fixtures ──
select col_default_is('public', 'competitions', 'free_hit_on_no_ball', 'true', 'competition_free_hit_defaults_on');
select col_hasnt_default('public', 'matches', 'free_hit_on_no_ball', 'match_flag_filled_by_trigger');
select ok(pg_temp.fh(), 'fixture_takes_competition_default_on');

insert into t select 'nofh', c.id from public.competitions c join public.matches m on m.competition_id = c.id where m.id = pg_temp.v('m');
update public.competitions set free_hit_on_no_ball = false where id = pg_temp.v('nofh');

select tests.authenticate_as_persona('coach');
select lives_ok(format($$
  insert into public.matches (season_id, competition_id, opponent_id, match_date, match_format, scoring_mode,
    overs_per_innings, xi_size, last_man_stands)
  select season_id, %L, opponent_id, now() + interval '2 days', match_format, scoring_mode, overs_per_innings, xi_size, last_man_stands
    from public.matches where id = %L
$$, pg_temp.v('nofh'), pg_temp.v('m')), 'coach_creates_fixture_without_the_flag');
select is((select free_hit_on_no_ball from public.matches where competition_id = pg_temp.v('nofh') order by match_date desc limit 1),
  false, 'fixture_takes_competition_default_off');
select lives_ok(format($$
  insert into public.matches (season_id, competition_id, opponent_id, match_date, match_format, scoring_mode,
    overs_per_innings, xi_size, last_man_stands, free_hit_on_no_ball)
  select season_id, %L, opponent_id, now() + interval '3 days', match_format, scoring_mode, overs_per_innings, xi_size, last_man_stands, true
    from public.matches where id = %L
$$, pg_temp.v('nofh'), pg_temp.v('m')), 'fixture_may_override_competition');
select is((select free_hit_on_no_ball from public.matches where competition_id = pg_temp.v('nofh') order by match_date desc limit 1),
  true, 'explicit_fixture_flag_wins');
select tests.clear_authentication();

-- ── scorer changes it before the first ball ──
select tests.authenticate_as_persona('scorer');
select tests.expect_error(format($$select public.set_match_free_hit(%L, false, %L)$$, pg_temp.v('m'), pg_temp.v('s')), 'NOT_LOCK_HOLDER');
select public.acquire_scoring_lock(pg_temp.v('m'), pg_temp.v('s'));
select tests.expect_error(format($$select public.set_match_free_hit(%L, null, %L)$$, pg_temp.v('m'), pg_temp.v('s')), 'INVALID_INPUT');
select lives_ok(format($$select public.set_match_free_hit(%L, false, %L)$$, pg_temp.v('m'), pg_temp.v('s')), 'scorer_sets_before_start');
select is(pg_temp.fh(), false, 'set_before_start_stored');
select public.start_match(pg_temp.v('m'), tests.xi_json(pg_temp.v('m'), true), tests.xi_json(pg_temp.v('m'), false), 'home', 'bat');
select public.start_innings(pg_temp.v('m'), 1, tests.match_player_id(pg_temp.v('m'), 'home', 1),
  tests.match_player_id(pg_temp.v('m'), 'home', 2), tests.match_player_id(pg_temp.v('m'), 'away', 11));
select lives_ok(format($$select public.set_match_free_hit(%L, true, %L)$$, pg_temp.v('m'), pg_temp.v('s')), 'scorer_sets_after_start_before_first_ball');
select is(pg_temp.fh(), true, 'set_after_start_stored');
select tests.clear_authentication();

select tests.authenticate_as_persona('other_scorer');
select tests.expect_error(format($$select public.set_match_free_hit(%L, false, %L)$$, pg_temp.v('m'), pg_temp.v('s2')), 'NOT_LOCK_HOLDER');
select tests.clear_authentication();

select tests.authenticate_as_persona('scorer');
select public.record_ball(jsonb_build_object('id', gen_random_uuid(), 'innings_id',
  (select id from public.innings where match_id = pg_temp.v('m') and innings_number = 1),
  'batter_id', tests.match_player_id(pg_temp.v('m'), 'home', 1), 'non_striker_id', tests.match_player_id(pg_temp.v('m'), 'home', 2),
  'bowler_id', tests.match_player_id(pg_temp.v('m'), 'away', 11), 'runs_off_bat', 0), 1, pg_temp.v('s'));
select tests.expect_error(format($$select public.set_match_free_hit(%L, false, %L)$$, pg_temp.v('m'), pg_temp.v('s')), 'MATCH_STARTED');
select is(pg_temp.fh(), true, 'unchanged_after_first_ball');
select tests.clear_authentication();

select * from finish();
rollback;
