-- Teams (roadmap 2.1): every match has a team, a competition is optional, senior/junior comes from the team.
begin;
select plan(45);

select tests.make_persona('coach');
select tests.make_persona('player');
select tests.make_persona('scorer');
select tests.make_persona('admin');
create temp table t (k text primary key, v uuid);
grant select, insert, update on t to anon, authenticated;
create function pg_temp.tv(k text) returns uuid language sql stable as $$ select v from t where t.k = tv.k $$;
create function pg_temp.team_of(m uuid) returns uuid language sql stable as $$ select team_id from public.matches where id = m $$;
create function pg_temp.changed(q text) returns int language plpgsql as $$
declare c int; begin execute q; get diagnostics c = row_count; return c; end $$;
grant execute on all functions in schema pg_temp to anon, authenticated;

-- ══ A match that arrives without a team gets the one its competition stands for ════════════════════
insert into public.seasons (name, start_date, end_date) values ('S1', '2026-01-01', '2026-12-31'), ('S2', '2027-01-01', '2027-12-31');
insert into t select 's1', id from public.seasons where name = 'S1';
insert into t select 's2', id from public.seasons where name = 'S2';
insert into public.opponents (canonical_name) values ('Teams Opp');
insert into t select 'opp', id from public.opponents where canonical_name = 'Teams Opp';
insert into public.competitions (name, season_id, category, overs_per_innings, xi_size) values
  ('Premier League', pg_temp.tv('s1'), 'senior', 25, 11), ('premier  league ', pg_temp.tv('s2'), 'senior', 20, 11),
  ('Premier League', pg_temp.tv('s1'), 'junior', 20, 8), ('Cup', pg_temp.tv('s1'), 'senior', 20, 11);
insert into t select 'lg1', id from public.competitions where season_id = pg_temp.tv('s1') and name = 'Premier League' and category = 'senior';
insert into t select 'lg2', id from public.competitions where season_id = pg_temp.tv('s2');
insert into t select 'jun', id from public.competitions where category = 'junior' and name = 'Premier League';
insert into t select 'cup', id from public.competitions where name = 'Cup';

select tests.authenticate_as_persona('coach');
select lives_ok(format($$with m as (insert into public.matches (season_id, competition_id, opponent_id, match_date) values (%L, %L, %L, now() + interval '3 days') returning id)
  insert into t select 'm_lg1', id from m$$, pg_temp.tv('s1'), pg_temp.tv('lg1'), pg_temp.tv('opp')), 'old_app_still_creates_fixtures');
with m as (insert into public.matches (season_id, competition_id, opponent_id, match_date) values (pg_temp.tv('s2'), pg_temp.tv('lg2'), pg_temp.tv('opp'), now() + interval '400 days') returning id) insert into t select 'm_lg2', id from m;
with m as (insert into public.matches (season_id, competition_id, opponent_id, match_date) values (pg_temp.tv('s1'), pg_temp.tv('jun'), pg_temp.tv('opp'), now() + interval '4 days') returning id) insert into t select 'm_jun', id from m;
with m as (insert into public.matches (season_id, competition_id, opponent_id, match_date) values (pg_temp.tv('s1'), pg_temp.tv('cup'), pg_temp.tv('opp'), now() + interval '5 days') returning id) insert into t select 'm_cup', id from m;
select tests.clear_authentication();
select is(pg_temp.team_of(pg_temp.tv('m_lg1')), pg_temp.team_of(pg_temp.tv('m_lg2')), 'one_team_across_seasons_whatever_the_case_and_spaces');
select isnt(pg_temp.team_of(pg_temp.tv('m_lg1')), pg_temp.team_of(pg_temp.tv('m_jun')), 'senior_and_junior_are_two_teams');
select is((select name || '/' || category from public.teams where id = pg_temp.team_of(pg_temp.tv('m_jun'))), 'Premier League/junior', 'team_named_and_classed_after_the_competition');
select is((select count(*)::int from public.team_competitions where team_id = pg_temp.team_of(pg_temp.tv('m_lg1'))), 2, 'the_team_is_entered_in_both_seasons_competitions');
select is((select overs_per_innings from public.matches where id = pg_temp.tv('m_lg1')), 25, 'competition_still_sets_the_overs');

-- ══ The move itself, on matches made before teams existed ══════════════════════════════════════════
create temp table before_move as select id, team_id, updated_at from public.matches;
alter table public.matches alter column team_id drop not null;
set local session_replication_role = replica;
update public.matches set team_id = null;
delete from public.team_competitions;
delete from public.teams;
set local session_replication_role = origin;
select private.move_matches_to_teams();
select is((select count(*)::int from public.matches where team_id is null), 0, 'every_match_moved');
select is((select count(*)::int from public.teams), 3, 'one_team_per_name_and_category');
select is(pg_temp.team_of(pg_temp.tv('m_lg1')), pg_temp.team_of(pg_temp.tv('m_lg2')), 'moved_across_seasons');
select is((select count(*)::int from public.matches m join before_move b using (id) where m.updated_at is distinct from b.updated_at), 0, 'the_move_does_not_mark_matches_as_changed');
select is((select count(*)::int from public.team_competitions), 4, 'every_competition_has_its_team');
alter table public.matches alter column team_id set not null;

-- ══ Friendlies ════════════════════════════════════════════════════════════════════════════════════
insert into t select 'first', pg_temp.team_of(pg_temp.tv('m_lg1'));
insert into t select 'cupteam', pg_temp.team_of(pg_temp.tv('m_cup'));
insert into t select 'juniors', pg_temp.team_of(pg_temp.tv('m_jun'));
select tests.authenticate_as_persona('coach');
select lives_ok(format($$with m as (insert into public.matches (season_id, team_id, opponent_id, match_date) values (%L, %L, %L, now() + interval '6 days') returning id)
  insert into t select 'friendly', id from m$$, pg_temp.tv('s1'), pg_temp.tv('first'), pg_temp.tv('opp')), 'coach_makes_a_friendly');
select is((select (overs_per_innings, xi_size, match_format::text, last_man_stands, free_hit_on_no_ball)::text from public.matches where id = pg_temp.tv('friendly')),
  (select (20, default_xi_size, 't20', false, true)::text from public.club_settings), 'friendly_has_playing_conditions');
select tests.expect_error(format($$insert into public.matches (season_id, opponent_id, match_date) values (%L, %L, now() + interval '6 days')$$, pg_temp.tv('s1'), pg_temp.tv('opp')), 'INVALID_INPUT');
select is(pg_temp.changed(format($$update public.matches set team_id = %L where id = %L$$, pg_temp.tv('cupteam'), pg_temp.tv('friendly'))), 1, 'coach_moves_an_upcoming_fixture_to_another_team');
select is(pg_temp.changed(format($$update public.matches set team_id = %L where id = %L$$, pg_temp.tv('first'), pg_temp.tv('friendly'))), 1, 'and_back');
select is((select count(*)::int from public.team_competitions where team_id = pg_temp.tv('cupteam')), 1, 'a_friendly_enters_no_competition');
-- A team chosen by hand is kept, and entered in the competition.
with m as (insert into public.matches (season_id, competition_id, team_id, opponent_id, match_date) values (pg_temp.tv('s1'), pg_temp.tv('cup'), pg_temp.tv('first'), pg_temp.tv('opp'), now() + interval '7 days') returning id) insert into t select 'm_chosen', id from m;
select is(pg_temp.team_of(pg_temp.tv('m_chosen')), pg_temp.tv('first'), 'chosen_team_kept');
select ok(exists (select 1 from public.team_competitions where team_id = pg_temp.tv('first') and competition_id = pg_temp.tv('cup')), 'chosen_team_entered');
select tests.clear_authentication();

-- ══ Selection follows the team ════════════════════════════════════════════════════════════════════
insert into public.players (first_name, last_name, is_junior) values ('Adult', 'T', false), ('Child', 'T', true);
insert into t select 'adult', id from public.players where first_name = 'Adult' and last_name = 'T';
insert into t select 'child', id from public.players where first_name = 'Child' and last_name = 'T';
insert into public.matches (season_id, team_id, opponent_id, match_date) values (pg_temp.tv('s1'), pg_temp.tv('juniors'), pg_temp.tv('opp'), now() + interval '8 days');
insert into t select 'jfriendly', id from public.matches where team_id = pg_temp.tv('juniors') and competition_id is null;
create function pg_temp.pick(m text, p text) returns text language sql stable as $$
  select format('select public.save_selection(%L, jsonb_build_array(jsonb_build_object(''player_id'', %L::uuid)))', pg_temp.tv(m), pg_temp.tv(p)) $$;
grant execute on function pg_temp.pick(text, text) to authenticated;
select tests.authenticate_as_persona('coach');
select lives_ok(pg_temp.pick('friendly', 'adult'), 'adult_picked_for_a_senior_friendly');
select lives_ok(pg_temp.pick('jfriendly', 'child'), 'child_picked_for_a_junior_friendly');
select tests.expect_error(pg_temp.pick('jfriendly', 'adult'), 'INVALID_INPUT');
select tests.clear_authentication();

-- ══ Stats ═════════════════════════════════════════════════════════════════════════════════════════
insert into t values ('played', tests.seed_match());
create temp table s0 as select player_id, total_runs, team_category from public.career_batting_stats;
create temp table c0 as select count(*)::int as n from public.competition_batting_stats;
select ok((select count(*) from s0) > 0, 'there_are_stats_to_compare');
update public.matches set competition_id = null where id = pg_temp.tv('played');
select results_eq($$select player_id, total_runs, team_category from public.career_batting_stats order by 1$$, $$select * from s0 order by 1$$, 'a_friendly_counts_in_career_stats');
select ok((select bool_and(competition_id is null) from public.competition_batting_stats), 'and_in_no_competition');
select is((select count(*)::int from public.career_batting_stats where team_category = 'junior'), 0, 'senior_before');
update public.teams set category = 'junior', name = 'Moved' where id = pg_temp.team_of(pg_temp.tv('played'));
select is((select count(*)::int from public.career_batting_stats where team_category = 'senior'), 0, 'category_comes_from_the_team');

-- ══ Merging ═══════════════════════════════════════════════════════════════════════════════════════
select tests.authenticate_as_persona('coach');
select tests.expect_error(format($$select public.merge_teams(%L, %L)$$, pg_temp.tv('cupteam'), pg_temp.tv('first')), 'FORBIDDEN');
select tests.authenticate_as_persona('admin');
select tests.expect_error(format($$select public.merge_teams(%L, %L)$$, pg_temp.tv('first'), pg_temp.tv('first')), 'INVALID_INPUT');
select tests.expect_error(format($$select public.merge_teams(%L, %L)$$, pg_temp.tv('juniors'), pg_temp.tv('first')), 'INVALID_INPUT');
select tests.expect_error(format($$select public.merge_teams(%L, %L)$$, gen_random_uuid(), pg_temp.tv('first')), 'NOT_FOUND');
select tests.authenticate_as_persona('scorer');
select public.acquire_scoring_lock(pg_temp.tv('m_cup'), '00000000-0000-4000-8000-000000000350');
select tests.authenticate_as_persona('admin');
select is(public.merge_teams(pg_temp.tv('cupteam'), pg_temp.tv('first')), 1, 'merge_says_how_many_matches_moved');
select is((select count(*)::int from public.teams where id = pg_temp.tv('cupteam')), 0, 'merged_team_is_gone');
select is(pg_temp.team_of(pg_temp.tv('m_cup')), pg_temp.tv('first'), 'its_match_moved');
select tests.authenticate_as_persona('scorer');
select lives_ok(format($$select public.renew_scoring_lock(%L, '00000000-0000-4000-8000-000000000350')$$, pg_temp.tv('m_cup')), 'scorer_keeps_the_match_through_a_merge');
-- The competition now stands for the merged team, so the old app does not bring the old one back.
select tests.authenticate_as_persona('coach');
with m as (insert into public.matches (season_id, competition_id, opponent_id, match_date) values (pg_temp.tv('s1'), pg_temp.tv('cup'), pg_temp.tv('opp'), now() + interval '9 days') returning id) insert into t select 'm_after', id from m;
select is(pg_temp.team_of(pg_temp.tv('m_after')), pg_temp.tv('first'), 'merged_team_used_from_then_on');

-- ══ Who may do what ═══════════════════════════════════════════════════════════════════════════════
select throws_ok($$insert into public.teams (name) values ('Nope')$$, '42501', null, 'coach_cannot_add_a_team');
select is(pg_temp.changed($$update public.teams set name = 'x'$$), 0, 'coach_cannot_edit_a_team');
select tests.authenticate_as_persona('admin');
select lives_ok($$insert into public.teams (name, category, age_group) values ('U13 A', 'junior', 'U13')$$, 'admin_adds_a_team');
select tests.expect_error($$insert into public.teams (name, age_group) values ('Odd', 'U99')$$, 'INVALID_INPUT');
select throws_ok($$insert into public.teams (name, category) values (' u13  a', 'junior')$$, '23505', null, 'no_two_teams_with_one_name');
select throws_ok(format($$delete from public.teams where id = %L$$, pg_temp.tv('first')), '23503', null, 'a_team_with_matches_stays');
select is(pg_temp.changed($$delete from public.teams where name = 'U13 A'$$), 1, 'an_unused_team_can_go');
select tests.authenticate_as_anon();
select ok((select count(*) from public.teams) > 0 and (select count(team_id) from public.matches) > 0, 'visitors_can_see_teams');
select throws_ok($$insert into public.teams (name) values ('Anon')$$, '42501', null, 'visitors_cannot_add');
select tests.clear_authentication();

select * from finish();
rollback;
