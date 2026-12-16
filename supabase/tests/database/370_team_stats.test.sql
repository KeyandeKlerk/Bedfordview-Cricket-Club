-- Statistics per team (roadmap 2.3): per season, and season_id null = all seasons.
begin;
select plan(16);
update public.club_settings set junior_display = 'first_name_initial';
select tests.make_persona('player');
select tests.make_persona('other_player');

insert into public.seasons (name, start_date, end_date) values ('T1', '2026-01-01', '2026-12-31'), ('T2', '2027-01-01', '2027-12-31');
insert into public.teams (name, category) values ('One', 'senior'), ('Two', 'senior');
insert into public.players (first_name, last_name, is_junior) values ('Kid', 'Star', true);
insert into public.opponents (canonical_name) values ('Stat Opp');
create function pg_temp.kid() returns uuid language sql stable security definer as $$ select id from public.players where first_name = 'Kid' and last_name = 'Star' $$;

-- One friendly: our two bat (runs each, one ball), they bat one ball bowled by ours (a catch by the second).
create function pg_temp.play(team text, season text, a uuid, b uuid, runs_a int) returns void language plpgsql as $$
declare m uuid; i1 uuid; i2 uuid; pa uuid; pb uuid; oa uuid; ob uuid;
begin
  insert into public.matches (season_id, team_id, opponent_id, match_date, xi_size)
  select s.id, t.id, o.id, s.start_date + 10, 2 from public.seasons s, public.teams t, public.opponents o
   where s.name = season and t.name = team and o.canonical_name = 'Stat Opp' returning id into m;
  insert into public.match_players (match_id, side, player_id, display_name, batting_order) values (m, 'home', a, null, 1) returning id into pa;
  insert into public.match_players (match_id, side, player_id, display_name, batting_order) values (m, 'home', b, null, 2) returning id into pb;
  insert into public.match_players (match_id, side, display_name, batting_order) values (m, 'away', 'O1', 1) returning id into oa;
  insert into public.match_players (match_id, side, display_name, batting_order) values (m, 'away', 'O2', 2) returning id into ob;
  insert into public.innings (match_id, innings_number, batting_side, status) values (m, 1, 'home', 'completed') returning id into i1;
  insert into public.innings (match_id, innings_number, batting_side, status) values (m, 2, 'away', 'completed') returning id into i2;
  insert into public.ball_events (id, match_id, innings_id, sequence_number, over_number, ball_in_over, batter_id, non_striker_id, bowler_id, runs_off_bat)
  values (gen_random_uuid(), m, i1, 1, 0, 1, pa, pb, oa, runs_a);
  insert into public.ball_events (id, match_id, innings_id, sequence_number, over_number, ball_in_over, batter_id, non_striker_id, bowler_id, runs_off_bat, dismissal_type, dismissed_player_id, fielder_id)
  values (gen_random_uuid(), m, i2, 1, 0, 1, oa, ob, pa, 0, 'caught', oa, pb);
end $$;
select pg_temp.play('One', 'T1', tests.player_id('player'), tests.player_id('other_player'), 4);
select pg_temp.play('One', 'T2', tests.player_id('player'), pg_temp.kid(), 3);
select pg_temp.play('Two', 'T1', tests.player_id('player'), tests.player_id('other_player'), 1);

create function pg_temp.bat(team text, season text) returns int language sql stable as $$
  select total_runs from public.team_batting_stats where player_id = tests.player_id('player')
     and team_id = (select id from public.teams where name = team) and season_id is not distinct from (select id from public.seasons where name = season) $$;
create function pg_temp.wkts(team text, season text) returns int language sql stable as $$
  select wickets from public.team_bowling_stats where player_id = tests.player_id('player')
     and team_id = (select id from public.teams where name = team) and season_id is not distinct from (select id from public.seasons where name = season) $$;
grant execute on all functions in schema pg_temp to anon;

select tests.authenticate_as_anon();
select is(pg_temp.bat('One', 'T1'), 4, 'runs_for_a_team_in_a_season');
select is(pg_temp.bat('One', 'T2'), 3, 'and_in_the_next');
select is(pg_temp.bat('One', null), 7, 'all_seasons_is_the_sum_once');
select is(pg_temp.bat('Two', null), 1, 'another_teams_runs_are_its_own');
select is((select sum(total_runs)::int from public.team_batting_stats where player_id = tests.player_id('player') and season_id is null),
  (select sum(total_runs)::int from public.career_batting_stats where player_id = tests.player_id('player')), 'the_teams_add_up_to_the_career');
select is((select matches from public.team_batting_stats where player_id = tests.player_id('player') and season_id is null and team_id = (select id from public.teams where name = 'One')), 2, 'matches_for_the_team');
select is((select highest_score from public.team_batting_stats where player_id = tests.player_id('player') and season_id is null and team_id = (select id from public.teams where name = 'One')), 4, 'highest_score_over_all_seasons');
select is(pg_temp.wkts('One', 'T1'), 1, 'wickets_in_a_season');
select is(pg_temp.wkts('One', null), 2, 'wickets_over_all_seasons');
select is((select total_dismissals from public.team_fielding_stats where player_id = tests.player_id('other_player') and season_id is null and team_id = (select id from public.teams where name = 'One')), 1, 'fielding_for_the_team');
select is((select count(*)::int from public.team_fielding_stats where player_id = tests.player_id('other_player')), 4, 'one_row_per_team_and_season_and_one_per_team');
select is((select distinct player_name from public.team_batting_stats where player_id = pg_temp.kid()), 'Kid S.', 'junior_names_follow_the_rule_in_a_senior_team');
select is((select distinct team_category from public.team_batting_stats where player_id = pg_temp.kid()), 'senior', 'category_is_the_teams');
select tests.clear_authentication();
update public.club_settings set junior_display = 'hidden';
select tests.authenticate_as_anon();
select is((select count(*)::int from public.team_batting_stats where player_id = pg_temp.kid() and season_id is null), (select count(*)::int from public.career_batting_stats where player_id = pg_temp.kid()), 'a_hidden_junior_is_treated_as_in_the_career_table');
select is((select count(*)::int from public.team_fielding_stats where player_name ilike '%Star%'), 0, 'and_never_named');
select throws_ok('delete from public.team_batting_stats', null, null, 'read_only');
select tests.clear_authentication();
select * from finish();
rollback;
