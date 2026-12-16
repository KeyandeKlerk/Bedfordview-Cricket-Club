-- Matches and scoring as modules, what modules need, and results entered by hand (roadmap 1.4).
begin;
select plan(53);
select is((select features @> '{"matches":true,"scoring":true}' from public.club_entitlements), true, 'existing_clients_have_both');
select tests.make_persona('player');
select tests.make_persona('coach');
select tests.make_persona('scorer');
select tests.make_persona('admin');
create function pg_temp.features(f jsonb) returns void language sql as $$ update public.club_entitlements set features = f $$;
create function pg_temp.changed(q text) returns int language plpgsql as $$
declare c int; begin execute q; get diagnostics c = row_count; return c; end $$;
create temp table t (k text primary key, v uuid);
grant select, insert on t to anon, authenticated;
create function pg_temp.tv(k text) returns uuid language sql stable as $$ select v from t where t.k = tv.k $$;
grant execute on all functions in schema pg_temp to anon, authenticated;

-- ══ What a module needs ═════════════════════════════════════════════════════════════════════════
select tests.expect_error($$update public.club_entitlements set features = '{"scoring":true}'$$, 'INVALID_INPUT');
select tests.expect_error($$update public.club_entitlements set features = '{"matches":true,"analytics":true}'$$, 'INVALID_INPUT');
select tests.expect_error($$update public.club_entitlements set features = '{"matches":true,"professional_scoring":true}'$$, 'INVALID_INPUT');
select tests.expect_error($$update public.club_entitlements set features = '{"team_management":true}'$$, 'INVALID_INPUT');
select tests.expect_error($$update public.club_entitlements set features = features || '{"matches":false}'$$, 'INVALID_INPUT');
select lives_ok($$update public.club_entitlements set features = '{"shop":true,"memberships":true,"media":true,"juniors":true}'$$, 'a_store_needs_neither');
select lives_ok($$update public.club_entitlements set features = '{"matches":true,"team_management":true}'$$, 'teams_need_no_scoring');

-- ══ Matches off: no new reference data or fixtures; what exists stays ═════════════════════════════
select pg_temp.features('{"matches":true,"scoring":true}');
insert into t values ('live', tests.seed_upcoming_match(2));
insert into t values ('next', tests.seed_upcoming_match(2)), ('past', tests.seed_upcoming_match(2));
update public.matches set match_date = now() - interval '5 hours' where id = pg_temp.tv('past');
select pg_temp.features('{"shop":true}');
select tests.authenticate_as_persona('admin');
select throws_ok($$insert into public.seasons (name, start_date, end_date) values ('X', '2030-01-01', '2030-12-31')$$, '42501', null, 'no_new_season');
select throws_ok($$insert into public.teams (name, category) values ('X', 'senior')$$, '42501', null, 'no_new_team');
select throws_ok($$insert into public.grounds (name) values ('X')$$, '42501', null, 'no_new_ground');
select throws_ok($$insert into public.opponents (canonical_name) values ('X')$$, '42501', null, 'no_new_opponent');
select throws_ok(format($$insert into public.competitions (name, season_id) select 'X', season_id from public.matches where id = %L$$, pg_temp.tv('next')), '42501', null, 'no_new_competition');
select throws_ok(format($$insert into public.matches (season_id, team_id, opponent_id, match_date) select season_id, team_id, opponent_id, now() from public.matches where id = %L$$, pg_temp.tv('next')), '42501', null, 'no_new_fixture');
select is(pg_temp.changed($$update public.seasons set name = name || '!'$$), 0, 'nor_changes_to_old_ones');
select is(pg_temp.changed(format($$delete from public.matches where id = %L$$, pg_temp.tv('next'))), 0, 'nor_deleting_them');
select tests.expect_error(format($$select public.record_match_result(%L, '{"result_type":"win"}')$$, pg_temp.tv('past')), 'FEATURE_DISABLED');
select is((select count(*)::int from public.matches where id in (select v from t)), 3, 'nothing_is_lost');

-- ══ Scoring off: a match under way is finished, a new one is not started ══════════════════════════
select tests.clear_authentication();
select pg_temp.features('{"matches":true,"scoring":true}');
select tests.authenticate_as_persona('scorer');
insert into t values ('session', gen_random_uuid());
select public.acquire_scoring_lock(pg_temp.tv('live'), pg_temp.tv('session'));
select public.start_match(pg_temp.tv('live'), tests.xi_json(pg_temp.tv('live'), true), tests.xi_json(pg_temp.tv('live'), false), 'home', 'bat');
select tests.clear_authentication();
select pg_temp.features('{"matches":true}');
select tests.authenticate_as_persona('scorer');
select tests.expect_error(format($$select public.acquire_scoring_lock(%L, gen_random_uuid())$$, pg_temp.tv('next')), 'FEATURE_DISABLED');
select lives_ok(format($$select public.acquire_scoring_lock(%L, %L)$$, pg_temp.tv('live'), pg_temp.tv('session')), 'the_scorer_of_a_live_match_keeps_it');
select lives_ok(format($$select public.start_innings(%L, 1, %L, %L, %L)$$, pg_temp.tv('live'), tests.match_player_id(pg_temp.tv('live'), 'home', 1), tests.match_player_id(pg_temp.tv('live'), 'home', 2), tests.match_player_id(pg_temp.tv('live'), 'away', 1)), 'and_plays_on');
select lives_ok(format($$select public.abandon_match(%L, 'rain')$$, pg_temp.tv('live')), 'and_can_end_it');

-- ══ A result entered by hand ══════════════════════════════════════════════════════════════════════
select tests.expect_error(format($$select public.record_match_result(%L, '{"result_type":"win"}')$$, pg_temp.tv('past')), 'FORBIDDEN');
select tests.authenticate_as_persona('player');
select tests.expect_error(format($$select public.record_match_result(%L, '{"result_type":"win"}')$$, pg_temp.tv('past')), 'FORBIDDEN');
select tests.authenticate_as_anon();
select throws_ok(format($$select public.record_match_result(%L, '{"result_type":"win"}')$$, pg_temp.tv('past')), '42501', null, 'visitors_cannot');
select tests.clear_authentication();
insert into public.selections (match_id, player_id, status, announced_at) values (pg_temp.tv('past'), tests.player_id('player'), 'selected', now());
delete from public.notifications;
select tests.authenticate_as_persona('coach');
select tests.expect_error(format($$select public.record_match_result(%L, '{"result_type":"win"}')$$, pg_temp.tv('next')), 'INVALID_TRANSITION');
select tests.expect_error(format($$select public.record_match_result(%L, '{"result_type":"win"}')$$, pg_temp.tv('live')), 'INVALID_TRANSITION');
select tests.expect_error(format($$select public.record_match_result(%L, '{"result_type":"winner"}')$$, pg_temp.tv('past')), 'INVALID_INPUT');
select tests.expect_error(format($$select public.record_match_result(%L, '{}')$$, pg_temp.tv('past')), 'INVALID_INPUT');
select tests.expect_error(format($$select public.record_match_result(%L, '{"result_type":"win","margin_runs":3,"margin_wickets":2}')$$, pg_temp.tv('past')), 'INVALID_INPUT');
select tests.expect_error(format($$select public.record_match_result(%L, '{"result_type":"tie","margin_runs":3}')$$, pg_temp.tv('past')), 'INVALID_INPUT');
select tests.expect_error(format($$select public.record_match_result(%L, '{"result_type":"win","margin_runs":0}')$$, pg_temp.tv('past')), 'INVALID_INPUT');
select tests.expect_error(format($$select public.record_match_result(%L, jsonb_build_object('result_type', 'win', 'our_score', repeat('1', 31)))$$, pg_temp.tv('past')), 'INVALID_INPUT');
select is(public.record_match_result(pg_temp.tv('past'), '{"result_type":"win","margin_runs":1,"our_score":" 150/6 (20) ","their_score":"149"}'),
  (select short_name || ' won by 1 run' from public.club_settings), 'worded_like_a_scored_match');
select is((select row(status, result_type, winning_side, margin_runs, our_score, their_score)::text from public.matches where id = pg_temp.tv('past')), '(completed,win,home,1,"150/6 (20)",149)', 'stored');
select is((select count(*)::int from public.notifications where user_id = tests.user_id('player') and type = 'match_completed'), 0, 'a_coach_cannot_read_others_notices');
select is(public.record_match_result(pg_temp.tv('past'), '{"result_type":"loss","margin_wickets":2}'),
  (select o.canonical_name || ' won by 2 wickets' from public.matches m join public.opponents o on o.id = m.opponent_id where m.id = pg_temp.tv('past')), 'corrected');
select is((select row(winning_side, margin_runs, margin_wickets, our_score)::text from public.matches where id = pg_temp.tv('past')), '(away,,2,)', 'a_correction_replaces_everything');
select is(public.record_match_result(pg_temp.tv('past'), '{"result_type":"loss"}'),
  (select o.canonical_name || ' won' from public.matches m join public.opponents o on o.id = m.opponent_id where m.id = pg_temp.tv('past')), 'the_margin_may_be_unknown');
select is(public.record_match_result(pg_temp.tv('past'), '{"result_type":"abandoned"}'), 'Match abandoned', 'abandoned');
select is((select status::text from public.matches where id = pg_temp.tv('past')), 'abandoned', 'with_that_status');
select is(public.record_match_result(pg_temp.tv('past'), '{"result_type":"draw"}'), 'Match drawn', 'and_back');
select tests.clear_authentication();
select is((select count(*)::int from public.notifications where user_id = tests.user_id('player') and type = 'match_completed'), 1, 'a_picked_player_hears_once');
select is((select status::text from public.selections where match_id = pg_temp.tv('past')), 'selected', 'and_is_not_marked_as_not_playing');
select tests.authenticate_as_anon();
select is((select result_text from public.matches where id = pg_temp.tv('past') and our_score is null), 'Match drawn', 'visitors_read_it');

select tests.clear_authentication();
update public.matches set status = 'cancelled', match_date = now() - interval '1 hour' where id = pg_temp.tv('next');
select tests.authenticate_as_persona('coach');
select tests.expect_error(format($$select public.record_match_result(%L, '{"result_type":"win"}')$$, pg_temp.tv('next')), 'INVALID_TRANSITION');
select tests.clear_authentication();
update public.matches set status = 'upcoming' where id = pg_temp.tv('next');

-- Someone has it open for scoring: one of the two is refused.
select tests.clear_authentication();
select pg_temp.features('{"matches":true,"scoring":true}');
update public.matches set match_date = now() - interval '1 hour' where id = pg_temp.tv('next');
select tests.authenticate_as_persona('scorer');
select public.acquire_scoring_lock(pg_temp.tv('next'), pg_temp.tv('session'));
select tests.authenticate_as_persona('coach');
select tests.expect_error(format($$select public.record_match_result(%L, '{"result_type":"win"}')$$, pg_temp.tv('next')), 'LOCK_HELD');
select tests.authenticate_as_persona('scorer');
select public.release_scoring_lock(pg_temp.tv('next'), pg_temp.tv('session'));
select tests.authenticate_as_persona('coach');
select lives_ok(format($$select public.record_match_result(%L, '{"result_type":"win"}')$$, pg_temp.tv('next')), 'free_again');
select tests.authenticate_as_persona('scorer');
select public.acquire_scoring_lock(pg_temp.tv('next'), pg_temp.tv('session'));
select tests.expect_error(format($$select public.start_match(%L, %L, %L, 'home', 'bat')$$, pg_temp.tv('next'), tests.xi_json(pg_temp.tv('next'), true), tests.xi_json(pg_temp.tv('next'), false)), 'INVALID_TRANSITION');
-- A club that limits coaches to their own teams (2.4) limits results and fixtures too.
select tests.clear_authentication();
update public.club_settings set limit_coaches_to_teams = true;
insert into t values ('last', tests.seed_upcoming_match(2));
select tests.authenticate_as_persona('coach');
select tests.expect_error(format($$select public.record_match_result(%L, '{"result_type":"win"}')$$, pg_temp.tv('past')), 'NOT_YOUR_TEAM');
select is(pg_temp.changed(format($$update public.matches set match_date = match_date where id = %L$$, pg_temp.tv('last'))), 0, 'no_fixture_of_another_team');
select tests.authenticate_as_persona('admin');
select is(pg_temp.changed(format($$update public.matches set match_date = match_date where id = %L$$, pg_temp.tv('last'))), 1, 'an_admin_changes_any');
select tests.clear_authentication();
select is((private.module_needs() ->> 'analytics'), 'scoring', 'needs_are_listed');
select * from finish();
rollback;
