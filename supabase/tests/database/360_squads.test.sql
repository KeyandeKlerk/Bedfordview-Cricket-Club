-- Squads, juniors playing up, and availability asked of chosen teams (roadmap 2.2).
begin;
select plan(55);

select tests.make_persona('player');
select tests.make_persona('other_player');
select tests.make_persona('coach');
select tests.make_persona('scorer');
select tests.make_persona('admin');
select tests.create_user('parent');
create temp table t (k text primary key, v uuid);
grant select, insert on t to anon, authenticated;
create function pg_temp.tv(k text) returns uuid language sql stable as $$ select v from t where t.k = tv.k $$;
create function pg_temp.changed(q text) returns int language plpgsql as $$
declare c int; begin execute q; get diagnostics c = row_count; return c; end $$;
-- How many notices of a type a person has had.
create function pg_temp.told(who text, what text) returns int language sql stable security definer as $$
  select count(*)::int from public.notifications n where n.user_id = tests.user_id(who) and n.type = what $$;
grant execute on all functions in schema pg_temp to anon, authenticated;

insert into public.seasons (name, start_date, end_date) values ('S1', '2026-01-01', '2026-12-31'), ('S2', '2027-01-01', '2027-12-31');
insert into t select lower(name), id from public.seasons where name in ('S1', 'S2');
insert into public.teams (name, category) values ('First', 'senior'), ('Second', 'senior'), ('Kids', 'junior'), ('Gone', 'senior');
insert into t select lower(name), id from public.teams where name in ('First', 'Second', 'Kids', 'Gone');
-- Two children of one parent.
insert into public.players (first_name, last_name, is_junior) values ('Kid', 'One', true), ('Kid', 'Two', true);
insert into t select lower(first_name || last_name), id from public.players where first_name = 'Kid';
insert into public.player_guardians (player_id, guardian_user_id, relationship)
select v, tests.user_id('parent'), 'parent' from t where k in ('kidone', 'kidtwo');

-- ══ Squads ════════════════════════════════════════════════════════════════════════════════════════
select tests.authenticate_as_persona('coach');
select is(public.save_squad(pg_temp.tv('first'), pg_temp.tv('s1'), array[tests.player_id('player'), pg_temp.tv('kidone'), tests.player_id('player')]), 2, 'coach_saves_a_squad_each_player_once');
select is(public.save_squad(pg_temp.tv('second'), pg_temp.tv('s1'), array[tests.player_id('player')]), 1, 'a_player_can_be_in_two_squads');
select is(public.save_squad(pg_temp.tv('kids'), pg_temp.tv('s1'), array[pg_temp.tv('kidone'), pg_temp.tv('kidtwo')]), 2, 'junior_squad');
select tests.expect_error(format($$select public.save_squad(%L, %L, array[%L::uuid])$$, pg_temp.tv('kids'), pg_temp.tv('s1'), tests.player_id('player')), 'INVALID_INPUT');
select tests.expect_error(format($$select public.save_squad(%L, %L, array[%L::uuid])$$, pg_temp.tv('first'), pg_temp.tv('s1'), gen_random_uuid()), 'INVALID_INPUT');
select tests.expect_error(format($$select public.save_squad(%L, %L, '{}')$$, gen_random_uuid(), pg_temp.tv('s1')), 'NOT_FOUND');
select is((select count(*)::int from public.team_players where team_id = pg_temp.tv('kids')), 2, 'a_refused_save_changes_nothing');
select public.save_squad(pg_temp.tv('first'), pg_temp.tv('s2'), array[tests.player_id('other_player')]);
select is((select count(*)::int from public.team_players where team_id = pg_temp.tv('first') and season_id = pg_temp.tv('s1')), 2, 'seasons_are_apart');
select throws_ok(format($$insert into public.team_players values (%L, %L, %L)$$, pg_temp.tv('first'), pg_temp.tv('s1'), tests.player_id('other_player')), '42501', null, 'only_through_the_rpc');
-- Two coaches with the page open: the second save keeps what the first one added, and removes only what it unticked.
select public.save_squad(pg_temp.tv('gone'), pg_temp.tv('s2'), array[tests.player_id('player')]);
select public.save_squad(pg_temp.tv('gone'), pg_temp.tv('s2'), array[tests.player_id('player'), tests.player_id('other_player')], array[tests.player_id('player')]);
select is(public.save_squad(pg_temp.tv('gone'), pg_temp.tv('s2'), array[pg_temp.tv('kidone')], array[tests.player_id('player')]), 2, 'a_save_from_an_old_page_merges');
select ok(exists (select 1 from public.team_players where team_id = pg_temp.tv('gone') and season_id = pg_temp.tv('s2') and player_id = tests.player_id('other_player')), 'the_other_coachs_addition_stays');
select ok(not exists (select 1 from public.team_players where team_id = pg_temp.tv('gone') and season_id = pg_temp.tv('s2') and player_id = tests.player_id('player')), 'what_this_coach_unticked_goes');
select tests.authenticate_as_persona('scorer');
select tests.expect_error(format($$select public.save_squad(%L, %L, '{}')$$, pg_temp.tv('first'), pg_temp.tv('s1')), 'FORBIDDEN');
select tests.authenticate_as_persona('player');
select is((select count(*)::int from public.team_players), 2, 'a_player_sees_only_their_own_squads');
select tests.authenticate_as('parent');
select is((select count(*)::int from public.team_players), 4, 'a_parent_sees_their_childrens_squads');
select tests.authenticate_as_anon();
select throws_ok($$select count(*) from public.team_players$$, '42501', null, 'visitors_see_no_squads');
select tests.clear_authentication();

-- ══ Who is asked ══════════════════════════════════════════════════════════════════════════════════
create function pg_temp.ask(k text, teams uuid[]) returns text language sql stable as $$
  select format($q$with w as (insert into public.availability_windows (season_id, title, starts_on, ends_on, deadline, team_ids)
    values (%L, %L, current_date + 1, current_date + 2, now() + interval '20 hours', %L::uuid[]) returning id) insert into t select %L, id from w$q$,
    pg_temp.tv('s1'), k, teams, k) $$;
grant execute on function pg_temp.ask(text, uuid[]) to authenticated;
delete from public.notifications;
select tests.authenticate_as_persona('coach');
select lives_ok(pg_temp.ask('w_two', array[pg_temp.tv('first'), pg_temp.tv('second'), pg_temp.tv('kids')]), 'coach_asks_three_teams');
select is(pg_temp.told('player', 'availability_window'), 1, 'in_two_asked_teams_told_once');
select is(pg_temp.told('parent', 'availability_window'), 1, 'parent_of_two_told_once');
select is(pg_temp.told('other_player', 'availability_window'), 0, 'not_in_those_squads_this_season_not_told');
select is((select count(*)::int from public.window_asked_players where window_id = pg_temp.tv('w_two')), 3, 'coach_sees_who_was_asked');
select tests.expect_error(pg_temp.ask('w_none', '{}'), 'INVALID_INPUT');
select tests.expect_error(pg_temp.ask('w_bad', array[gen_random_uuid()]), 'INVALID_INPUT');
select throws_ok(format($$update public.availability_windows set team_ids = null where id = %L$$, pg_temp.tv('w_two')), '42501', null, 'who_is_asked_is_fixed_once_sent');
select tests.authenticate_as_persona('player');
select ok(exists (select 1 from public.window_asked_players where window_id = pg_temp.tv('w_two') and player_id = tests.player_id('player')), 'player_knows_they_are_asked');
select tests.authenticate_as_persona('other_player');
select ok(not exists (select 1 from public.window_asked_players where window_id = pg_temp.tv('w_two') and player_id = tests.player_id('other_player')), 'and_the_other_that_they_are_not');
select tests.clear_authentication();
select private.send_availability_reminders();
select is(pg_temp.told('player', 'availability_reminder'), 1, 'asked_and_silent_is_reminded');
select is(pg_temp.told('other_player', 'availability_reminder'), 0, 'not_asked_not_reminded');
-- Someone added to the squad later is reminded and can answer.
select tests.authenticate_as_persona('coach');
select public.save_squad(pg_temp.tv('second'), pg_temp.tv('s1'), array[tests.player_id('player'), tests.player_id('other_player')]);
select tests.clear_authentication();
select private.send_availability_reminders();
select is(pg_temp.told('other_player', 'availability_reminder'), 1, 'added_later_is_reminded');
select tests.authenticate_as_persona('other_player');
select lives_ok(format($$select public.submit_availability(%L, %L, 'available', null)$$, pg_temp.tv('w_two'), tests.player_id('other_player')), 'added_later_can_answer');
-- Everyone, as before.
select tests.authenticate_as_persona('coach');
select pg_temp.told('coach', 'availability_window');
do $$ begin execute pg_temp.ask('w_all', null); end $$;
select is(pg_temp.told('other_player', 'availability_window'), 2, 'a_request_to_everyone_reaches_everyone'); -- and the one for joining late
select is((select coalesce(sum(total_windows), 0)::int from public.player_reliability where player_id = tests.player_id('player')), 0, 'silence_is_not_counted_in_reliability');

-- ══ Several teams in one request: each player is asked about their own team's matches ══════════════════
select tests.clear_authentication();
create function pg_temp.chased() returns int language sql stable as $$
  select count(*)::int from public.notifications n where n.user_id = tests.user_id('parent') and n.type = 'availability_reminder' and n.idempotency_key like '%' || pg_temp.tv('w_two') || '%' $$;
insert into public.opponents (canonical_name) values ('Window Opp');
insert into public.matches (season_id, team_id, opponent_id, match_date, availability_window_id)
select pg_temp.tv('s1'), pg_temp.tv(k), o.id, now() + interval '2 days', pg_temp.tv('w_two') from unnest(array['first', 'kids', 'kids']) k, public.opponents o where o.canonical_name = 'Window Opp';
insert into t select 'wm_kids' || row_number() over (order by m.id), m.id from public.matches m where m.availability_window_id = pg_temp.tv('w_two') and m.team_id = pg_temp.tv('kids');
insert into t select 'wm_first', m.id from public.matches m where m.availability_window_id = pg_temp.tv('w_two') and m.team_id = pg_temp.tv('first');
delete from public.notifications;
select tests.authenticate_as('parent');
select public.submit_match_availability(pg_temp.tv('w_two'), pg_temp.tv('kidtwo'), pg_temp.tv('wm_kids1'), 'available', null);
select public.submit_availability(pg_temp.tv('w_two'), pg_temp.tv('kidone'), 'available', null);
select tests.clear_authentication();
select private.send_availability_reminders();
select is(pg_temp.chased(), 1, 'one_own_match_unanswered_is_reminded');
delete from public.notifications;
select tests.authenticate_as('parent');
select public.submit_match_availability(pg_temp.tv('w_two'), pg_temp.tv('kidtwo'), pg_temp.tv('wm_kids2'), 'available', null);
select tests.clear_authentication();
select private.send_availability_reminders();
select is(pg_temp.chased(), 0, 'another_teams_match_is_not_chased');
update public.matches set availability_window_id = null where id in (pg_temp.tv('wm_kids1'), pg_temp.tv('wm_kids2'));
delete from public.player_availability where player_id = pg_temp.tv('kidtwo');
select private.send_availability_reminders();
select is(pg_temp.chased(), 1, 'with_no_match_of_their_own_the_general_question_is_chased');
-- A child who is no longer a junior cannot play for the junior team, so it does not ask them.
update public.players set is_junior = false where id = pg_temp.tv('kidtwo');
select ok(pg_temp.tv('kidtwo') not in (select private.window_asks(pg_temp.tv('w_two'))), 'someone_who_no_longer_qualifies_is_not_asked');
select is((select count(*)::int from public.window_asked_players where window_id = pg_temp.tv('w_two') and player_id = pg_temp.tv('kidtwo')), 0, 'and_the_screens_agree');
update public.players set is_junior = true where id = pg_temp.tv('kidtwo');
delete from public.matches where id in (pg_temp.tv('wm_first'), pg_temp.tv('wm_kids1'), pg_temp.tv('wm_kids2'));

select tests.authenticate_as_persona('coach');
-- ══ Added after the request went out: told at once ═════════════════════════════════════════════════
select tests.clear_authentication();
delete from public.notifications;
select tests.authenticate_as_persona('coach');
select public.save_squad(pg_temp.tv('second'), pg_temp.tv('s1'), '{}');
select public.save_squad(pg_temp.tv('second'), pg_temp.tv('s1'), array[tests.player_id('other_player')]);
select is(pg_temp.told('other_player', 'availability_window'), 0, 'someone_who_already_answered_is_not_told');
select tests.clear_authentication();
delete from public.player_availability where player_id = tests.player_id('other_player');
select tests.authenticate_as_persona('coach');
select public.save_squad(pg_temp.tv('second'), pg_temp.tv('s1'), '{}');
select public.save_squad(pg_temp.tv('second'), pg_temp.tv('s1'), array[tests.player_id('other_player'), tests.player_id('player'), pg_temp.tv('kidtwo')]);
select is(pg_temp.told('other_player', 'availability_window'), 1, 'added_late_is_told_now');
select is(pg_temp.told('player', 'availability_window'), 0, 'already_asked_through_another_team_is_not_told_again');
select is(pg_temp.told('parent', 'availability_window'), 0, 'nor_is_the_parent_of_a_child_already_asked');
select public.save_squad(pg_temp.tv('second'), pg_temp.tv('s1'), '{}');
select public.save_squad(pg_temp.tv('second'), pg_temp.tv('s1'), array[tests.player_id('other_player')]);
select is(pg_temp.told('other_player', 'availability_window'), 1, 'removed_and_added_again_is_told_once');
select public.save_squad(pg_temp.tv('kids'), pg_temp.tv('s1'), array[pg_temp.tv('kidone')]);
select public.save_squad(pg_temp.tv('kids'), pg_temp.tv('s1'), array[pg_temp.tv('kidone'), pg_temp.tv('kidtwo')]);
select is(pg_temp.told('parent', 'availability_window'), 1, 'a_second_child_added_late_is_its_own_notice');
select public.save_squad(pg_temp.tv('first'), pg_temp.tv('s2'), array[tests.player_id('other_player'), tests.player_id('player')]);
select is(pg_temp.told('player', 'availability_window'), 0, 'another_seasons_squad_asks_nobody');
-- ══ Teams that go ═════════════════════════════════════════════════════════════════════════════════
select public.save_squad(pg_temp.tv('gone'), pg_temp.tv('s1'), array[tests.player_id('player'), pg_temp.tv('kidtwo')]);
do $$ begin execute pg_temp.ask('w_gone', array[pg_temp.tv('gone'), pg_temp.tv('first')]); execute pg_temp.ask('w_kids', array[pg_temp.tv('kids')]); end $$;
select tests.authenticate_as_persona('admin');
select public.merge_teams(pg_temp.tv('gone'), pg_temp.tv('first'));
select is((select team_ids from public.availability_windows where id = pg_temp.tv('w_gone')), array[pg_temp.tv('first')], 'an_open_request_follows_the_merge');
select is((select count(*)::int from public.team_players where team_id = pg_temp.tv('first') and season_id = pg_temp.tv('s1')), 3, 'squads_are_merged');
delete from public.teams where id = pg_temp.tv('kids');
select is((select team_ids from public.availability_windows where id = pg_temp.tv('w_kids')), '{}'::uuid[], 'a_deleted_team_leaves_the_request');
select is((select count(*)::int from public.window_asked_players where window_id = pg_temp.tv('w_kids')), 0, 'and_nobody_else_is_asked_instead');

-- ══ Juniors playing up ════════════════════════════════════════════════════════════════════════════
select tests.clear_authentication();
insert into public.teams (name, category) values ('Colts', 'junior');
insert into public.opponents (canonical_name) values ('Squad Opp');
insert into public.matches (season_id, team_id, opponent_id, match_date)
select pg_temp.tv('s1'), tm.id, o.id, now() + interval '5 days' from public.teams tm, public.opponents o where tm.name in ('First', 'Colts') and o.canonical_name = 'Squad Opp';
insert into t select 'm_' || lower(tm.name), m.id from public.matches m join public.teams tm on tm.id = m.team_id where tm.name in ('First', 'Colts');
create function pg_temp.pick(m text, p uuid) returns text language sql stable as $$
  select format('select public.save_selection(%L, jsonb_build_array(jsonb_build_object(''player_id'', %L::uuid)))', pg_temp.tv(m), p) $$;
grant execute on function pg_temp.pick(text, uuid) to authenticated;
update public.club_settings set junior_display = 'hidden';
select tests.authenticate_as_persona('coach');
select lives_ok(pg_temp.pick('m_first', pg_temp.tv('kidone')), 'a_junior_plays_for_a_senior_team');
select tests.expect_error(pg_temp.pick('m_colts', tests.player_id('player')), 'INVALID_INPUT');
select public.save_selection(pg_temp.tv('m_first'), jsonb_build_array(jsonb_build_object('player_id', pg_temp.tv('kidone')), jsonb_build_object('player_id', tests.player_id('player'))));
select public.announce_selection(pg_temp.tv('m_first'));
select tests.authenticate_as_anon();
select is((select array_agg(player_id order by player_id) from public.public_selections where match_id = pg_temp.tv('m_first')), array[tests.player_id('player'), null], 'a_hidden_junior_stays_hidden_in_a_senior_side');
select tests.clear_authentication();

-- ══ Personal data and the module switch ═══════════════════════════════════════════════════════════
select tests.authenticate_as_persona('player');
select is(jsonb_array_length(public.export_my_data() -> 'squads'), 2, 'squads_are_in_the_export');
select public.prepare_my_erasure();
select tests.clear_authentication();
select is((select count(*)::int from public.team_players where player_id = tests.player_id('player')), 0, 'erasure_removes_squads');
update public.club_entitlements set features = features || '{"team_management":false}';
select tests.authenticate_as_persona('coach');
select tests.expect_error(format($$select public.save_squad(%L, %L, '{}')$$, pg_temp.tv('first'), pg_temp.tv('s1')), 'FEATURE_DISABLED');
select tests.authenticate_as_anon();
select throws_ok($$select count(*) from public.window_asked_players$$, '42501', null, 'visitors_cannot_see_who_is_asked');
select tests.clear_authentication();

select * from finish();
rollback;
