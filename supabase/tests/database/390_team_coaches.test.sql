-- Coaches limited to their own teams, and to the private details of their own players (roadmap 2.4).
begin;
select plan(94);

select tests.make_persona('player');
select tests.make_persona('other_player');
select tests.make_persona('coach');
select tests.make_persona('scorer');
select tests.make_persona('admin');
select tests.create_user('coach2');
insert into public.user_roles (user_id, role) values (tests.user_id('coach2'), 'coach');
select tests.create_user('parent');
create temp table t (k text primary key, v uuid);
grant select, insert on t to anon, authenticated;
create function pg_temp.tv(k text) returns uuid language sql stable as $$ select v from t where t.k = tv.k $$;
create function pg_temp.changed(q text) returns int language plpgsql as $$
declare c int; begin execute q; get diagnostics c = row_count; return c; end $$;
-- How many of the private things about a player the caller can read: details, age group, guardians, consents.
create function pg_temp.seen(p uuid) returns text language sql stable as $$
  select (select count(*) from public.player_private where player_id = p) || '/' || (select count(*) from public.player_age_groups where player_id = p)
      || '/' || (select count(*) from public.player_guardians where player_id = p) || '/' || (select count(*) from public.consents where subject_player_id = p) $$;
create function pg_temp.limit_coaches(on_ boolean) returns void language sql security definer as $$ update public.club_settings set limit_coaches_to_teams = on_ $$;
grant execute on all functions in schema pg_temp to anon, authenticated;

insert into public.seasons (name, start_date, end_date, is_active) values
  ('Old', current_date - 800, current_date - 400, false), ('Now', current_date - 100, current_date + 200, true);
insert into t select lower(name), id from public.seasons where name in ('Old', 'Now');
insert into public.teams (name, category) values ('Mine', 'senior'), ('Theirs', 'senior'), ('Minors', 'junior');
insert into t select lower(name), id from public.teams where name in ('Mine', 'Theirs', 'Minors');
insert into public.opponents (canonical_name) values ('Visitors');
insert into t select 'opp', id from public.opponents where canonical_name = 'Visitors';
insert into public.players (first_name, last_name, is_junior, is_active) values
  ('Ann', 'Squad', true, true), ('Ben', 'Else', true, true), ('Cas', 'New', false, false), ('Dee', 'Picked', true, true), ('Eve', 'Past', true, true);
insert into t select lower(first_name), id from public.players where last_name in ('Squad', 'Else', 'New', 'Picked', 'Past');
update public.player_private set date_of_birth = '2014-05-05', phone = '0820000000' where player_id in (select v from t where k in ('ann', 'ben', 'dee', 'eve'));
insert into public.player_guardians (player_id, guardian_user_id, relationship)
select v, tests.user_id('parent'), 'parent' from t where k in ('ann', 'ben', 'dee', 'eve');
insert into public.consents (subject_player_id, given_by_user_id, kind, version)
select v, tests.user_id('parent'), 'photo', '1' from t where k in ('ann', 'ben', 'dee', 'eve');
insert into public.team_players (team_id, season_id, player_id) values
  (pg_temp.tv('mine'), pg_temp.tv('now'), pg_temp.tv('ann')), (pg_temp.tv('theirs'), pg_temp.tv('now'), pg_temp.tv('ben')),
  (pg_temp.tv('theirs'), pg_temp.tv('now'), pg_temp.tv('dee')), (pg_temp.tv('theirs'), pg_temp.tv('now'), pg_temp.tv('eve')),
  (pg_temp.tv('mine'), pg_temp.tv('old'), pg_temp.tv('eve'));
create function pg_temp.fixture(k text, team text, days int) returns uuid language sql as $$
  insert into public.matches (season_id, team_id, opponent_id, match_date, match_format, overs_per_innings, xi_size)
  values (pg_temp.tv('now'), pg_temp.tv(team), pg_temp.tv('opp'), now() + make_interval(days => days), 't20', 20, 11) returning id $$;
grant execute on all functions in schema pg_temp to authenticated;
insert into t select 'm_mine', pg_temp.fixture('m', 'mine', 5);
insert into t select 'm_theirs', pg_temp.fixture('m', 'theirs', 5);
create function pg_temp.request(title text, teams uuid[]) returns uuid language sql as $$
  insert into public.availability_windows (season_id, title, starts_on, ends_on, deadline, team_ids)
  values (pg_temp.tv('now'), title, current_date + 4, current_date + 6, now() + interval '3 days', teams) returning id $$;
grant execute on all functions in schema pg_temp to authenticated;
insert into t select 'w_all', pg_temp.request('All', null);
insert into t select 'w_mine', pg_temp.request('Mine', array[pg_temp.tv('mine')]);
insert into t select 'w_theirs', pg_temp.request('Theirs', array[pg_temp.tv('theirs')]);
insert into t select 'w_both', pg_temp.request('Both', array[pg_temp.tv('mine'), pg_temp.tv('theirs')]);
insert into public.player_availability (window_id, player_id, status, note, submitted_by)
select w.v, p.v, 'available', 'note', tests.user_id('parent') from t w, t p where w.k in ('w_all', 'w_theirs') and p.k in ('ann', 'ben');

-- ══ Who coaches what ══════════════════════════════════════════════════════════════════════════════
select tests.authenticate_as_persona('admin');
select is(public.save_team_coaches(pg_temp.tv('mine'), array[tests.user_id('coach'), tests.user_id('coach')]), 1, 'admin_gives_a_team_its_coach');
select is(public.save_team_coaches(pg_temp.tv('minors'), array[tests.user_id('coach'), tests.user_id('coach2')]), 2, 'a_team_can_have_two');
select is(public.save_team_coaches(pg_temp.tv('minors'), '{}', '{}'), 2, 'a_save_from_an_old_page_keeps_what_another_admin_added');
select is(public.save_team_coaches(pg_temp.tv('minors'), '{}'), 0, 'and_none_again');
select tests.expect_error(format($$select public.save_team_coaches(%L, array[%L::uuid])$$, pg_temp.tv('mine'), tests.user_id('player')), 'INVALID_INPUT');
select tests.expect_error(format($$select public.save_team_coaches(%L, '{}')$$, gen_random_uuid()), 'NOT_FOUND');
select is((select count(*)::int from public.team_staff), 1, 'a_refused_save_changes_nothing');
select is((select team_ids from public.list_coaches() where user_id = tests.user_id('coach')), array[pg_temp.tv('mine')], 'admin_lists_coaches_and_teams');
select is((select team_ids from public.list_coaches() where user_id = tests.user_id('coach2')), '{}'::uuid[], 'a_coach_without_a_team_is_listed');
select is(public.my_coached_teams(), null, 'an_admin_is_not_limited');
select throws_ok(format($$insert into public.team_staff values (%L, %L)$$, pg_temp.tv('theirs'), tests.user_id('coach')), '42501', null, 'only_through_the_rpc');
select tests.authenticate_as_persona('coach');
select is((select count(*)::int from public.team_staff), 1, 'a_coach_sees_their_own_teams');
select tests.expect_error(format($$select public.save_team_coaches(%L, '{}')$$, pg_temp.tv('mine')), 'FORBIDDEN');
select tests.expect_error($$select * from public.list_coaches()$$, 'FORBIDDEN');
select tests.authenticate_as('coach2');
select is((select count(*)::int from public.team_staff), 0, 'but_not_another_coachs');
select tests.authenticate_as_anon();
select throws_ok($$select count(*) from public.team_staff$$, '42501', null, 'visitors_see_no_coaches');
select throws_ok($$select limit_coaches_to_teams from public.club_settings$$, '42501', null, 'nor_the_setting');

select tests.clear_authentication();
insert into public.selections (match_id, player_id, status, withdrawn_reason, withdrawn_at, withdrawal_kind)
values (pg_temp.tv('m_theirs'), pg_temp.tv('ben'), 'withdrawn', 'ill', now(), 'player');
insert into t select 'm_linked', pg_temp.fixture('m', 'mine', 6);

-- ══ Off: nothing changes ══════════════════════════════════════════════════════════════════════════
select tests.authenticate_as('coach2');
select is(public.my_coached_teams(), null, 'off_nobody_is_limited');
select is(pg_temp.seen(pg_temp.tv('ben')), '1/1/1/1', 'off_private_details_are_open_to_coaches');
select is(pg_temp.changed(format($$update public.matches set match_date = match_date where id = %L$$, pg_temp.tv('m_theirs'))), 1, 'off_any_fixture');
select is(public.save_squad(pg_temp.tv('minors'), pg_temp.tv('now'), array[pg_temp.tv('ben')]), 1, 'off_any_squad');
select public.save_squad(pg_temp.tv('minors'), pg_temp.tv('now'), '{}');
select is(pg_temp.changed(format($$update public.availability_windows set title = 'All' where id = %L$$, pg_temp.tv('w_all'))), 1, 'off_any_request');
select is((select count(*)::int from public.player_availability), 4, 'off_every_answer');
select is((select count(*)::int from public.selections where match_id = pg_temp.tv('m_theirs')), 1, 'off_every_selection');
select is((select count(*)::int from public.player_reliability where player_id = pg_temp.tv('ben')), 1, 'off_reliability');
select is((select count(*)::int from public.my_editable_players()), (select count(*)::int from public.players), 'off_any_player');

-- ══ On ════════════════════════════════════════════════════════════════════════════════════════════
select pg_temp.limit_coaches(true);
select tests.authenticate_as_persona('coach');
select is(public.my_coached_teams(), array[pg_temp.tv('mine')], 'on_their_teams');
-- Names stay, private details do not.
select is((select count(*)::int from public.players where id in (pg_temp.tv('ann'), pg_temp.tv('ben'))), 2, 'names_stay_visible');
select is(pg_temp.seen(pg_temp.tv('ann')), '1/1/1/1', 'squad_player_is_open');
select is(pg_temp.seen(pg_temp.tv('ben')), '0/0/0/0', 'another_teams_player_is_closed');
select is(pg_temp.seen(pg_temp.tv('eve')), '0/0/0/0', 'a_squad_of_a_season_that_ended_does_not_count');
select is((select count(*)::int from public.player_private where player_id = tests.player_id('coach')), (select count(*)::int from public.players where user_id = tests.user_id('coach')), 'their_own_profile_stays');
select ok(pg_temp.tv('ben') in (select public.list_guarded_players()), 'having_a_guardian_is_known_without_who');
select is((select count(*)::int from public.player_reliability where player_id = pg_temp.tv('ann')), 1, 'reliability_of_their_player');
select is((select count(*)::int from public.player_reliability where player_id = pg_temp.tv('ben')), 0, 'no_reliability_of_others');
-- Fixtures.
select lives_ok($$insert into t select 'm_new', pg_temp.fixture('m', 'mine', 9)$$, 'adds_a_fixture_for_their_team');
select throws_ok($$select pg_temp.fixture('m', 'theirs', 9)$$, '42501', null, 'not_for_another');
select is(pg_temp.changed(format($$update public.matches set match_date = match_date where id = %L$$, pg_temp.tv('m_mine'))), 1, 'changes_their_fixture');
select is(pg_temp.changed(format($$update public.matches set match_date = match_date where id = %L$$, pg_temp.tv('m_theirs'))), 0, 'not_anothers');
select throws_ok(format($$update public.matches set team_id = %L where id = %L$$, pg_temp.tv('theirs'), pg_temp.tv('m_mine')), '42501', null, 'nor_gives_one_away');
-- Requests.
select is((select count(*)::int from public.player_availability where window_id = pg_temp.tv('w_all')), 2, 'answers_to_everyone_requests');
select is((select count(*)::int from public.player_availability where window_id = pg_temp.tv('w_theirs')), 1, 'elsewhere_only_their_players_answer');
select throws_ok(format($$update public.matches set availability_window_id = %L where id = %L$$, pg_temp.tv('w_theirs'), pg_temp.tv('m_mine')), '42501', null, 'cannot_link_to_another_teams_request');
select is(pg_temp.changed(format($$update public.matches set availability_window_id = %L where id = %L$$, pg_temp.tv('w_all'), pg_temp.tv('m_mine'))), 1, 'links_to_an_everyone_request');
select is(pg_temp.changed(format($$update public.matches set availability_window_id = null where id = %L$$, pg_temp.tv('m_mine'))), 1, 'and_unlinks');
select lives_ok($$select pg_temp.request('New', array[pg_temp.tv('mine')])$$, 'asks_their_team');
select throws_ok($$select pg_temp.request('New', null)$$, '42501', null, 'not_everyone');
select throws_ok($$select pg_temp.request('New', array[pg_temp.tv('mine'), pg_temp.tv('theirs')])$$, '42501', null, 'nor_another_team_as_well');
select is(pg_temp.changed(format($$update public.availability_windows set title = 'x' where id = %L$$, pg_temp.tv('w_mine'))), 1, 'changes_their_request');
select is(pg_temp.changed(format($$update public.availability_windows set title = 'x' where id in (%L, %L, %L)$$, pg_temp.tv('w_all'), pg_temp.tv('w_theirs'), pg_temp.tv('w_both'))), 0, 'no_other_request');
-- Squads and sides.
select is((select count(*)::int from public.selections where match_id = pg_temp.tv('m_theirs')), 0, 'why_another_teams_player_withdrew_is_closed');
select tests.expect_error(format($$select public.save_squad(%L, %L, '{}')$$, pg_temp.tv('theirs'), pg_temp.tv('now')), 'NOT_YOUR_TEAM');
select tests.expect_error(format($$select public.save_selection(%L, '[]')$$, pg_temp.tv('m_theirs')), 'NOT_YOUR_TEAM');
select tests.expect_error(format($$select public.announce_selection(%L)$$, pg_temp.tv('m_theirs')), 'NOT_YOUR_TEAM');
select tests.expect_error(format($$select public.abandon_match(%L, 'rain')$$, pg_temp.tv('m_theirs')), 'NOT_YOUR_TEAM');
select is(public.save_selection(pg_temp.tv('m_mine'), jsonb_build_array(jsonb_build_object('player_id', pg_temp.tv('dee'), 'position', 1))), 1, 'picks_a_player_from_another_team');
select is(pg_temp.seen(pg_temp.tv('dee')), '1/1/1/1', 'and_then_sees_their_details');
select is(public.announce_selection(pg_temp.tv('m_mine')), 1, 'announces');
select public.save_selection(pg_temp.tv('m_mine'), '[]');
select is(pg_temp.seen(pg_temp.tv('dee')), '0/0/0/0', 'withdrawn_closes_them_again');
select lives_ok(format($$select public.abandon_match(%L, 'rain')$$, pg_temp.tv('m_new')), 'abandons_their_match');
select is(public.save_squad(pg_temp.tv('mine'), pg_temp.tv('now'), array[pg_temp.tv('ann'), pg_temp.tv('eve')]), 2, 'changes_their_squad');
select is(pg_temp.seen(pg_temp.tv('eve')), '1/1/1/1', 'a_player_added_is_open');
select public.save_squad(pg_temp.tv('mine'), pg_temp.tv('now'), array[pg_temp.tv('ann')]);
select is(pg_temp.seen(pg_temp.tv('eve')), '0/0/0/0', 'a_player_removed_is_closed');
-- Players.
select lives_ok($$insert into public.players (first_name, last_name) values ('Fay', 'Added')$$, 'adds_a_player');
select is(pg_temp.changed($$update public.players set last_name = 'Addedd' where first_name = 'Fay'$$), 1, 'corrects_them_while_they_have_no_squad');
select is(pg_temp.changed(format($$update public.players set is_active = true where id = %L$$, pg_temp.tv('cas'))), 1, 'approves_a_registration');
select is(pg_temp.changed(format($$update public.players set last_name = last_name where id = %L$$, pg_temp.tv('ann'))), 1, 'changes_their_player');
select is(pg_temp.changed(format($$update public.players set last_name = 'X' where id = %L$$, pg_temp.tv('ben'))), 0, 'not_another_teams');
select ok(pg_temp.tv('ben') not in (select public.my_editable_players()) and pg_temp.tv('ann') in (select public.my_editable_players()), 'the_screens_are_told_the_same');

-- An admin links their match to another team's request: the fixture can still be changed, and its answers read.
select tests.clear_authentication();
update public.matches set availability_window_id = pg_temp.tv('w_theirs') where id = pg_temp.tv('m_linked');
select tests.authenticate_as_persona('coach');
select is(pg_temp.changed(format($$update public.matches set match_date = match_date + interval '1 hour' where id = %L$$, pg_temp.tv('m_linked'))), 1, 'a_fixture_an_admin_linked_can_still_be_changed');
select is((select count(*)::int from public.player_availability where window_id = pg_temp.tv('w_theirs')), 2, 'and_its_answers_read');
select is(pg_temp.changed(format($$update public.matches set availability_window_id = null where id = %L$$, pg_temp.tv('m_linked'))), 1, 'and_unlinked');

-- A coach without a team.
select tests.authenticate_as('coach2');
select is(public.my_coached_teams(), '{}'::uuid[], 'no_team');
select is(pg_temp.seen(pg_temp.tv('ann')), '0/0/0/0', 'no_team_no_details');
select is((select count(*)::int from public.player_availability), 0, 'no_team_no_answers');
select throws_ok($$insert into public.players (first_name, last_name) values ('Gus', 'Added')$$, '42501', null, 'no_team_no_new_players');
select is((select count(*)::int from public.my_editable_players()), 0, 'no_team_no_edits');

-- The coach is also this child's parent.
select tests.clear_authentication();
insert into public.player_guardians (player_id, guardian_user_id, relationship) values (pg_temp.tv('ben'), tests.user_id('coach2'), 'parent');
select tests.authenticate_as('coach2');
select is(left(pg_temp.seen(pg_temp.tv('ben')), 3), '1/1', 'a_parent_still_sees_their_child');
select is((select count(*)::int from public.player_reliability where player_id = pg_temp.tv('ben')), 1, 'and_their_reliability');

-- Others are untouched.
select tests.authenticate_as_persona('admin');
select is(pg_temp.seen(pg_temp.tv('eve')), '1/1/1/1', 'admin_sees_everyone');
select lives_ok($$select pg_temp.fixture('m', 'theirs', 12)$$, 'admin_adds_for_any_team');
select lives_ok($$select pg_temp.request('Admin', null)$$, 'admin_asks_everyone');
select is(pg_temp.changed(format($$update public.players set last_name = last_name where id = %L$$, pg_temp.tv('ben'))), 1, 'admin_changes_anyone');
select tests.authenticate_as_persona('scorer');
select is(public.my_coached_teams(), null, 'a_scorer_is_not_a_coach');
select is(pg_temp.seen(pg_temp.tv('ann')), '0/0/0/0', 'a_scorer_sees_no_details');
select lives_ok(format($$select public.abandon_match(%L, 'rain')$$, pg_temp.tv('m_theirs')), 'a_scorer_abandons_any_match');

-- ══ Teams and roles change ════════════════════════════════════════════════════════════════════════
select tests.authenticate_as_persona('admin');
select public.merge_teams(pg_temp.tv('mine'), pg_temp.tv('theirs'));
select is((select team_ids from public.list_coaches() where user_id = tests.user_id('coach')), array[pg_temp.tv('theirs')], 'a_merge_brings_the_coaches');
select tests.authenticate_as_persona('coach');
select is(public.export_my_data() -> 'coached_teams', '["Theirs"]'::jsonb, 'in_their_own_data');
select tests.authenticate_as_persona('admin');
select public.revoke_role(tests.user_id('coach'), 'coach');
select public.grant_role(tests.user_id('coach'), 'coach');
select is((select team_ids from public.list_coaches() where user_id = tests.user_id('coach')), '{}'::uuid[], 'a_role_given_back_brings_no_old_teams');
select is(public.save_team_coaches(pg_temp.tv('theirs'), array[tests.user_id('coach')]), 1, 'set_again');
select public.revoke_role(tests.user_id('coach'), 'coach');
select tests.authenticate_as_persona('coach');
select is((select count(*)::int from public.team_staff), 0, 'no_role_no_team');
select is(pg_temp.seen(pg_temp.tv('ben')), '0/0/0/0', 'no_role_no_details');
select tests.clear_authentication();
select private.bootstrap_apply('{"limit_coaches_to_teams": false}');
select is((select limit_coaches_to_teams from public.club_settings), false, 'provisioning_can_set_it');
select ok(exists (select 1 from audit.log where table_name = 'team_staff'), 'audited');

select * from finish();
rollback;
