-- Scoring extras (20261202000500): revise_innings, list_scorers, my_pending_handover, scorer read of players.
begin;
select plan(27);

select tests.make_persona('scorer');
select tests.make_persona('other_scorer');
select tests.make_persona('coach');
select tests.make_persona('admin');
select tests.make_persona('player');
select tests.make_persona('guardian');   -- creates a junior player

create temp table t (k text primary key, v uuid);
grant select, insert, update on t to anon, authenticated;
insert into t values ('m', tests.seed_upcoming_match(11)), ('s', gen_random_uuid());
create function pg_temp.mid() returns uuid language sql stable as $$ select v from t where k = 'm' $$;
create function pg_temp.sess() returns uuid language sql stable as $$ select v from t where k = 's' $$;
create function pg_temp.inn(n int) returns public.innings language sql stable as
  $$ select i from public.innings i where i.match_id = pg_temp.mid() and i.innings_number = n $$;
grant execute on function pg_temp.mid(), pg_temp.sess(), pg_temp.inn(int) to authenticated;

select tests.authenticate_as_persona('scorer');
select public.acquire_scoring_lock(pg_temp.mid(), pg_temp.sess());
select public.start_match(pg_temp.mid(), tests.xi_json(pg_temp.mid(), true), tests.xi_json(pg_temp.mid(), false), 'home', 'bat');
select public.start_innings(pg_temp.mid(), 1, tests.match_player_id(pg_temp.mid(), 'home', 1),
  tests.match_player_id(pg_temp.mid(), 'home', 2), tests.match_player_id(pg_temp.mid(), 'away', 11));

-- ── revise_innings ────────────────────────────────────────────────────────────
select lives_ok(format($$select public.revise_innings(%L, overs => 12, session_id => %L)$$, (pg_temp.inn(1)).id, pg_temp.sess()),
  'revise_overs_lives');
select is((pg_temp.inn(1)).total_overs_override, 12, 'revise_sets_total_overs_override');
select public.record_ball(jsonb_build_object('id', gen_random_uuid(), 'innings_id', (pg_temp.inn(1)).id,
  'batter_id', tests.match_player_id(pg_temp.mid(), 'home', 1), 'non_striker_id', tests.match_player_id(pg_temp.mid(), 'home', 2),
  'bowler_id', tests.match_player_id(pg_temp.mid(), 'away', 11), 'runs_off_bat', 1), 1, pg_temp.sess());
select lives_ok(format($$select public.revise_innings(%L, target => 90, is_dls => true, session_id => %L)$$, (pg_temp.inn(1)).id, pg_temp.sess()),
  'revise_target_lives');
select is(((pg_temp.inn(1)).target, (pg_temp.inn(1)).is_dls, (pg_temp.inn(1)).total_overs_override)::text, '(90,t,12)',
  'revise_target_sets_dls_keeps_overs');
select lives_ok(format($$select public.revise_innings(%L, overs => 15, session_id => %L)$$, (pg_temp.inn(1)).id, pg_temp.sess()),
  'revise_overs_only');
select is(((pg_temp.inn(1)).target, (pg_temp.inn(1)).is_dls)::text, '(90,t)', 'revise_overs_only_keeps_target_and_dls');
select tests.expect_error(format($$select public.revise_innings(%L, overs => 0, session_id => %L)$$, (pg_temp.inn(1)).id, pg_temp.sess()), 'INVALID_INPUT');
select tests.expect_error(format($$select public.revise_innings(%L, overs => 101, session_id => %L)$$, (pg_temp.inn(1)).id, pg_temp.sess()), 'INVALID_INPUT');
select tests.expect_error(format($$select public.revise_innings(%L, target => -1, session_id => %L)$$, (pg_temp.inn(1)).id, pg_temp.sess()), 'INVALID_INPUT');
select tests.expect_error(format($$select public.revise_innings(%L, session_id => %L)$$, (pg_temp.inn(1)).id, pg_temp.sess()), 'INVALID_INPUT');
select tests.expect_error(format($$select public.revise_innings(%L, overs => 10, session_id => %L)$$, gen_random_uuid(), pg_temp.sess()), 'NOT_FOUND');
select tests.expect_error(format($$select public.revise_innings(%L, overs => 10, session_id => %L)$$, (pg_temp.inn(1)).id, gen_random_uuid()), 'NOT_LOCK_HOLDER');
select tests.clear_authentication();
select is((select count(*) from audit.log where table_name = 'innings' and action = 'UPDATE'
             and record_id = (pg_temp.inn(1)).id::text and source = 'rpc:revise_innings'), 3::bigint, 'revise_innings_audited');

-- Not below the overs already started (7 legal balls → 2 overs minimum).
select tests.authenticate_as_persona('scorer');
select public.record_ball(jsonb_build_object('id', gen_random_uuid(), 'innings_id', (pg_temp.inn(1)).id,
  'batter_id', tests.match_player_id(pg_temp.mid(), 'home', 2), 'non_striker_id', tests.match_player_id(pg_temp.mid(), 'home', 1),
  'bowler_id', tests.match_player_id(pg_temp.mid(), 'away', 11)), s, pg_temp.sess()) from generate_series(2, 6) s;
select public.record_ball(jsonb_build_object('id', gen_random_uuid(), 'innings_id', (pg_temp.inn(1)).id,
  'batter_id', tests.match_player_id(pg_temp.mid(), 'home', 1), 'non_striker_id', tests.match_player_id(pg_temp.mid(), 'home', 2),
  'bowler_id', tests.match_player_id(pg_temp.mid(), 'away', 10)), 7, pg_temp.sess());
select tests.expect_error(format($$select public.revise_innings(%L, overs => 1, session_id => %L)$$, (pg_temp.inn(1)).id, pg_temp.sess()), 'INVALID_INPUT');
select public.end_innings((pg_temp.inn(1)).id, 'test', pg_temp.sess());
select tests.expect_error(format($$select public.revise_innings(%L, overs => 10, session_id => %L)$$, (pg_temp.inn(1)).id, pg_temp.sess()), 'INNINGS_NOT_IN_PROGRESS');
-- The pending innings 2 can take a DLS target.
select public.revise_innings((pg_temp.inn(2)).id, overs => 10, target => 60, is_dls => true, session_id => pg_temp.sess());
select is(((pg_temp.inn(2)).status, (pg_temp.inn(2)).target, (pg_temp.inn(2)).is_dls, (pg_temp.inn(2)).total_overs_override)::text,
  '(pending,60,t,10)', 'revise_pending_innings_dls');

-- ── handover: list_scorers + my_pending_handover ─────────────────────────────
select is((select count(*) from public.list_scorers() s where s.user_id in (tests.user_id('scorer'), tests.user_id('other_scorer'), tests.user_id('admin'))),
  3::bigint, 'list_scorers_lists_scorers_and_admins');
select is((select count(*) from public.list_scorers() s where s.user_id = tests.user_id('coach')), 0::bigint, 'list_scorers_excludes_coach');
select is((select count(*) from public.list_scorers() s where s.display_name is null), 0::bigint, 'list_scorers_names_everyone');
select tests.clear_authentication();
select tests.authenticate_as_persona('other_scorer');
select is(public.my_pending_handover(pg_temp.mid()), false, 'no_pending_handover_before_offer');
select tests.clear_authentication();
select tests.authenticate_as_persona('scorer');
select public.request_handover(pg_temp.mid(), tests.user_id('other_scorer'));
select is(public.my_pending_handover(pg_temp.mid()), false, 'pending_handover_only_for_target');
select tests.clear_authentication();
select tests.authenticate_as_persona('other_scorer');
select is(public.my_pending_handover(pg_temp.mid()), true, 'pending_handover_for_target');
select tests.clear_authentication();
update private.scoring_sessions set handover_requested_at = now() - interval '6 minutes' where match_id = pg_temp.mid();
select tests.authenticate_as_persona('other_scorer');
select is(public.my_pending_handover(pg_temp.mid()), false, 'expired_handover_not_pending');
select tests.clear_authentication();

select tests.authenticate_as_persona('coach');
select is((select count(*) from public.list_scorers())::int > 0, true, 'coach_can_list_scorers');
select tests.authenticate_as_persona('player');
select tests.expect_error($$select * from public.list_scorers()$$, 'FORBIDDEN');
select tests.clear_authentication();

-- ── players: scorers see juniors, never player_private ───────────────────────
select tests.authenticate_as_persona('scorer');
select is((select count(*) from public.players where id = tests.player_id('junior')), 1::bigint, 'scorer_sees_junior_player');
select is((select count(*) from public.player_private where player_id in (tests.player_id('junior'), tests.player_id('player'))),
  0::bigint, 'scorer_cannot_read_player_private');
select tests.clear_authentication();

select * from finish();
rollback;
