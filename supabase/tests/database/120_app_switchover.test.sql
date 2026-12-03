-- App switch-over DB additions (20261202000100): create_my_player, award_penalty_runs, list_audit_events,
-- anon read of the innings openers.
begin;
select plan(53);

select tests.make_persona('scorer');
select tests.make_persona('other_scorer');
select tests.make_persona('coach');
select tests.make_persona('shop');
select tests.make_persona('admin');
select tests.make_persona('player');

create temp table t (k text primary key, v uuid);
grant select, insert, update on t to anon, authenticated;

-- ── create_my_player (caller: coach persona, no linked player) ───────────────
select tests.authenticate_as_persona('coach');
insert into t values ('cmp', public.create_my_player('  Alex ', 'Adult', (current_date - interval '30 years')::date, '082 111 2222')::uuid);
select tests.clear_authentication();
select is((select row(first_name, last_name, is_junior, is_active, user_id = tests.user_id('coach'))::text
             from public.players where id = (select v from t where k = 'cmp')),
  '(Alex,Adult,f,f,t)', 'create_my_player_creates_inactive_linked');
select is((select row(email, phone, date_of_birth)::text from public.player_private
            where player_id = (select v from t where k = 'cmp')),
  format('(coach@test.local,"082 111 2222",%s)', (current_date - interval '30 years')::date),
  'create_my_player_private_row_email_phone_dob');
select is((select count(*) from audit.log where table_name = 'players' and action = 'INSERT'
             and record_id = (select v::text from t where k = 'cmp') and source = 'rpc:create_my_player'),
  1::bigint, 'create_my_player_audited');

select tests.authenticate_as_persona('coach');
select tests.expect_error($$select public.create_my_player('Alex', 'Again', date '1990-01-01', null)$$, 'CLAIM_EXISTS');
select tests.authenticate_as_persona('player');   -- already linked via the persona
select tests.expect_error($$select public.create_my_player('Pat', 'Again', date '1990-01-01', null)$$, 'CLAIM_EXISTS');
select tests.authenticate_as_persona('shop');
select tests.expect_error($$select public.create_my_player('Kid', 'Minor', (current_date - interval '10 years')::date, null)$$, 'INVALID_INPUT');
select tests.expect_error($$select public.create_my_player('Kid', 'Almost', (current_date - interval '18 years')::date + 1, null)$$, 'INVALID_INPUT');
select tests.expect_error($$select public.create_my_player('', 'Blank', date '1990-01-01', null)$$, 'INVALID_INPUT');
select tests.expect_error($$select public.create_my_player('Bad', 'Phone', date '1990-01-01', 'abc')$$, 'INVALID_INPUT');
select tests.expect_error($$select public.create_my_player('No', 'Dob', null, null)$$, 'INVALID_INPUT');
select tests.clear_authentication();
select is((select count(*) from public.players where first_name in ('Kid', 'Bad', 'No', '')), 0::bigint, 'create_my_player_invalid_creates_nothing');
select tests.authenticate_as_anon();
select throws_ok($$select public.create_my_player('Anon', 'Ymous', date '1990-01-01', null)$$, '42501', null, 'create_my_player_anon_denied');
select tests.clear_authentication();
-- rate limit: 5 per hour per user (failed calls roll their counter back, so seed the window at its limit)
insert into private.rate_limits (key, window_start, count)
  values ('create_my_player:u:' || tests.user_id('shop'), date_bin(interval '1 hour', now(), timestamptz 'epoch'), 5);
select tests.authenticate_as_persona('shop');
select tests.expect_error($$select public.create_my_player('Rate', 'Limited', date '1990-01-01', null)$$, 'RATE_LIMITED');
select tests.clear_authentication();
-- minor/CLAIM_EXISTS tests above are named per the task; assert them explicitly too
select is((select count(*) from public.players where user_id = tests.user_id('coach')), 1::bigint, 'create_my_player_twice_claim_exists');
select is((select count(*) from public.players where last_name in ('Minor', 'Almost')), 0::bigint, 'create_my_player_minor_rejected');

update public.club_entitlements set billing_status = 'suspended';
select tests.authenticate_as_persona('other_scorer');
select tests.expect_error($$select public.create_my_player('Sus', 'Pended', date '1990-01-01', null)$$, 'CLUB_SUSPENDED');
select tests.clear_authentication();
update public.club_entitlements set billing_status = 'active';
select is((select count(*) from public.players where last_name = 'Pended'), 0::bigint, 'create_my_player_suspended');

-- ── award_penalty_runs ───────────────────────────────────────────────────────
insert into t values ('m3', tests.seed_upcoming_match(11)), ('s3', gen_random_uuid()), ('m', tests.seed_upcoming_match(11)), ('s', gen_random_uuid()), ('m2', tests.seed_upcoming_match(11)), ('s2', gen_random_uuid());
create function pg_temp.m2() returns uuid language sql stable as $$ select v from t where k = 'm2' $$;
create function pg_temp.sess2() returns uuid language sql stable as $$ select v from t where k = 's2' $$;
grant execute on function pg_temp.m2(), pg_temp.sess2() to authenticated;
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

select public.award_penalty_runs(pg_temp.mid(), 'home', 5, 'ball hit helmet', pg_temp.sess());
select is((pg_temp.inn(1)).bonus_runs, 5, 'award_penalty_adds_bonus_to_side');
select is(private.innings_runs((pg_temp.inn(1)).id), 5, 'award_penalty_counts_in_innings_runs');
select tests.expect_error(format($$select public.award_penalty_runs(%L, 'home', 0, 'x', %L)$$, pg_temp.mid(), pg_temp.sess()), 'INVALID_INPUT');
select tests.expect_error(format($$select public.award_penalty_runs(%L, 'home', 11, 'x', %L)$$, pg_temp.mid(), pg_temp.sess()), 'INVALID_INPUT');
select tests.expect_error(format($$select public.award_penalty_runs(%L, 'home', 5, ' ', %L)$$, pg_temp.mid(), pg_temp.sess()), 'INVALID_INPUT');
select tests.expect_error(format($$select public.award_penalty_runs(gen_random_uuid(), 'home', 5, 'x', %L)$$, pg_temp.sess()), 'NOT_FOUND');
-- penalty to the fielding side during innings 1: its (not yet started) innings 2 is created pending
select public.award_penalty_runs(pg_temp.mid(), 'away', 3, 'pitch damage', pg_temp.sess());
select is((select row(batting_side, status, bonus_runs)::text from public.innings
            where match_id = pg_temp.mid() and innings_number = 2), '(away,pending,3)', 'award_penalty_creates_pending_innings');
select public.end_innings((pg_temp.inn(1)).id, 'Test innings', pg_temp.sess());
select is((select row(status, bonus_runs, target)::text from public.innings
            where match_id = pg_temp.mid() and innings_number = 2), '(pending,3,6)', 'end_innings_keeps_pending_bonus_and_sets_target');
select public.award_penalty_runs(pg_temp.mid(), 'home', 2, 'late penalty', pg_temp.sess());
select is((pg_temp.inn(2)).target, 8, 'award_penalty_updates_pending_target');
select is((pg_temp.inn(1)).bonus_runs, 7, 'award_penalty_accumulates');
select is((select array_agg(row(to_side, runs, reason, awarded_by = tests.user_id('scorer'))::text order by to_side, runs)
             from public.penalty_awards where match_id = pg_temp.mid()),
  array['(home,2,"late penalty",t)', '(home,5,"ball hit helmet",t)', '(away,3,"pitch damage",t)'], 'award_penalty_records_each_award_with_reason');
select is((select count(*) from public.penalty_awards where match_id = pg_temp.mid()), 3::bigint, 'award_penalty_failed_calls_record_nothing');
select throws_ok($$insert into public.penalty_awards (match_id, innings_id, to_side, runs, reason) select match_id, id, 'home', 1, 'x' from public.innings limit 1$$, '42501', null, 'penalty_awards_no_client_insert');
select tests.authenticate_as_persona('other_scorer');
select tests.expect_error(format($$select public.award_penalty_runs(%L, 'home', 1, 'x', %L)$$, pg_temp.mid(), gen_random_uuid()), 'NOT_LOCK_HOLDER');
select tests.authenticate_as_persona('coach');
select tests.expect_error(format($$select public.award_penalty_runs(%L, 'home', 1, 'x', %L)$$, pg_temp.mid(), pg_temp.sess()), 'FORBIDDEN');
select tests.clear_authentication();
select is((pg_temp.inn(1)).bonus_runs, 7, 'award_penalty_requires_lock_holder');

-- ── anon reads the openers ───────────────────────────────────────────────────
insert into t values ('inn1', (pg_temp.inn(1)).id), ('opener', tests.match_player_id(pg_temp.mid(), 'home', 1));
select tests.authenticate_as_anon();
select is((select opening_striker_id from public.innings where id = (select v from t where k = 'inn1')),
  (select v from t where k = 'opener'), 'anon_reads_innings_openers');
select tests.clear_authentication();

select tests.authenticate_as_anon();
select is((select sum(runs) from public.penalty_awards), 10::bigint, 'anon_reads_penalty_awards_runs');
select throws_ok($$select reason from public.penalty_awards$$, '42501', null, 'anon_cannot_select_penalty_award_reason');
select tests.clear_authentication();

-- start_innings re-call (change openers) before the first ball with a pending later innings pre-created
select tests.authenticate_as_persona('scorer');
select public.acquire_scoring_lock(pg_temp.m2(), pg_temp.sess2());
select public.start_match(pg_temp.m2(), tests.xi_json(pg_temp.m2(), true), tests.xi_json(pg_temp.m2(), false), 'home', 'bat');
select public.start_innings(pg_temp.m2(), 1, tests.match_player_id(pg_temp.m2(), 'home', 1),
  tests.match_player_id(pg_temp.m2(), 'home', 2), tests.match_player_id(pg_temp.m2(), 'away', 11));
select public.award_penalty_runs(pg_temp.m2(), 'away', 5, 'before first ball', pg_temp.sess2());
select lives_ok(format($$select public.start_innings(%L, 1, %L, %L, %L)$$, pg_temp.m2(),
  tests.match_player_id(pg_temp.m2(), 'home', 3), tests.match_player_id(pg_temp.m2(), 'home', 4),
  tests.match_player_id(pg_temp.m2(), 'away', 10)), 'start_innings_recall_with_pending_later_innings');
select is((select row(opening_striker_id = tests.match_player_id(pg_temp.m2(), 'home', 3), status)::text from public.innings
            where match_id = pg_temp.m2() and innings_number = 1), '(t,in_progress)', 'start_innings_recall_replaced_openers');
select is((select row(status, bonus_runs)::text from public.innings where match_id = pg_temp.m2() and innings_number = 2),
  '(pending,5)', 'start_innings_recall_keeps_pending_innings');
select tests.expect_error(format($$select public.start_innings(%L, 2, %L, %L, %L)$$, pg_temp.m2(),
  tests.match_player_id(pg_temp.m2(), 'away', 1), tests.match_player_id(pg_temp.m2(), 'away', 2),
  tests.match_player_id(pg_temp.m2(), 'home', 11)), 'INVALID_TRANSITION');
select tests.clear_authentication();

-- test format (4 innings): no pre-created next innings for the awarded side
update public.matches set match_format = 'test' where id = (select v from t where k = 'm3');
select tests.authenticate_as_persona('scorer');
select public.acquire_scoring_lock((select v from t where k = 'm3'), (select v from t where k = 's3'));
select public.start_match((select v from t where k = 'm3'), tests.xi_json((select v from t where k = 'm3'), true), tests.xi_json((select v from t where k = 'm3'), false), 'home', 'bat');
select public.start_innings((select v from t where k = 'm3'), 1, tests.match_player_id((select v from t where k = 'm3'), 'home', 1),
  tests.match_player_id((select v from t where k = 'm3'), 'home', 2), tests.match_player_id((select v from t where k = 'm3'), 'away', 11));
select tests.expect_error(format($$select public.award_penalty_runs(%L, 'away', 5, 'x', %L)$$, (select v from t where k = 'm3'), (select v from t where k = 's3')), 'INVALID_TRANSITION');
select is((select count(*) from public.innings where match_id = (select v from t where k = 'm3')), 1::bigint, 'test_format_penalty_creates_no_innings');
select is((select count(*) from public.penalty_awards where match_id = (select v from t where k = 'm3')), 0::bigint, 'test_format_penalty_records_nothing');
select public.end_innings((select id from public.innings where match_id = (select v from t where k = 'm3') and innings_number = 1), 'Test innings', (select v from t where k = 's3'));
select public.start_innings((select v from t where k = 'm3'), 2, tests.match_player_id((select v from t where k = 'm3'), 'away', 1),
  tests.match_player_id((select v from t where k = 'm3'), 'away', 2), tests.match_player_id((select v from t where k = 'm3'), 'home', 11));
select public.award_penalty_runs((select v from t where k = 'm3'), 'away', 5, 'x', (select v from t where k = 's3'));
select is((select row(batting_side, bonus_runs)::text from public.innings where match_id = (select v from t where k = 'm3') and innings_number = 2), '(away,5)', 'test_format_penalty_credits_started_innings');
select is((select row(to_side, runs)::text from public.penalty_awards where match_id = (select v from t where k = 'm3')), '(away,5)', 'test_format_penalty_award_row_matches_side');
select tests.clear_authentication();

-- ── list_audit_events ────────────────────────────────────────────────────────
select tests.authenticate_as_persona('coach');
select tests.expect_error($$select * from public.list_audit_events()$$, 'FORBIDDEN');
select tests.authenticate_as_persona('admin');
select cmp_ok((select count(*) from public.list_audit_events()), '>', 0::bigint, 'list_audit_events_admin_reads');
select is((select count(*) from public.list_audit_events('players') where table_name <> 'players'), 0::bigint, 'list_audit_events_filters_by_table');
select cmp_ok((select count(*) from public.list_audit_events('players')), '>', 0::bigint, 'list_audit_events_table_filter_has_rows');
select is((select count(*) from public.list_audit_events('players', (select v::text from t where k = 'cmp'))
            where record_id <> (select v::text from t where k = 'cmp')), 0::bigint, 'list_audit_events_filters_by_record');
select is((select count(*) from public.list_audit_events(null, null, tests.user_id('coach'))
            where actor_user_id is distinct from tests.user_id('coach')), 0::bigint, 'list_audit_events_filters_by_actor');
select is((select array_agg(id) from public.list_audit_events(page_size => 3)), (select array_agg(id order by id desc) from (select id from public.list_audit_events(page_size => 3)) x), 'list_audit_events_newest_first_paged');
select is((select count(*) from public.list_audit_events(page_size => 2, before_id => (select max(id) from public.list_audit_events())) where id >= (select max(id) from public.list_audit_events())), 0::bigint, 'list_audit_events_before_id');
select tests.clear_authentication();

select * from finish();
rollback;
