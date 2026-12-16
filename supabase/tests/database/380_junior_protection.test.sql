-- One setting, three steps (junior_display): full = off, first_name_initial = level 1, hidden = level 2.
begin;
select plan(22);
select is((select junior_display from public.club_settings), 'full', 'a_new_club_starts_with_everything_shown');
select tests.make_persona('player');
select tests.make_persona('coach');
select tests.make_persona('scorer');
insert into public.seasons (name, start_date, end_date) values ('P1', '2026-01-01', '2026-12-31');
insert into public.teams (name, category) values ('Grown', 'senior'), ('Cubs', 'junior');
insert into public.competitions (season_id, name, category)
  select id, c.name, c.cat from public.seasons, (values ('Men', 'senior'), ('U13', 'junior')) c(name, cat) where seasons.name = 'P1';
insert into public.players (first_name, last_name, is_junior) values ('Kid', 'Star', true);
insert into public.opponents (canonical_name) values ('P Opp');
create function pg_temp.kid() returns uuid language sql stable security definer as $$ select id from public.players where first_name = 'Kid' and last_name = 'Star' $$;

-- The child opens the batting, bowls the only ball of the reply and takes the catch.
create function pg_temp.play(team text, comp text, who uuid) returns void language plpgsql as $$
declare m uuid; i1 uuid; i2 uuid; pa uuid; pb uuid; oa uuid; ob uuid;
begin
  insert into public.matches (season_id, team_id, competition_id, opponent_id, match_date, xi_size)
  select s.id, t.id, c.id, o.id, s.start_date + 10, 2 from public.seasons s, public.teams t, public.competitions c, public.opponents o
   where s.name = 'P1' and t.name = team and c.name = comp and o.canonical_name = 'P Opp' returning id into m;
  insert into public.match_players (match_id, side, player_id, batting_order) values (m, 'home', who, 1) returning id into pa;
  insert into public.match_players (match_id, side, display_name, batting_order) values (m, 'home', 'Guest', 2) returning id into pb;
  insert into public.match_players (match_id, side, display_name, batting_order) values (m, 'away', 'O1', 1) returning id into oa;
  insert into public.match_players (match_id, side, display_name, batting_order) values (m, 'away', 'O2', 2) returning id into ob;
  insert into public.innings (match_id, innings_number, batting_side, status) values (m, 1, 'home', 'completed') returning id into i1;
  insert into public.innings (match_id, innings_number, batting_side, status) values (m, 2, 'away', 'completed') returning id into i2;
  insert into public.ball_events (id, match_id, innings_id, sequence_number, over_number, ball_in_over, batter_id, non_striker_id, bowler_id, runs_off_bat)
  values (gen_random_uuid(), m, i1, 1, 0, 1, pa, pb, oa, 4);
  insert into public.ball_events (id, match_id, innings_id, sequence_number, over_number, ball_in_over, batter_id, non_striker_id, bowler_id, runs_off_bat, dismissal_type, dismissed_player_id, fielder_id)
  values (gen_random_uuid(), m, i2, 1, 0, 1, oa, ob, pa, 0, 'caught', oa, pa);
end $$;
select pg_temp.play('Cubs', 'U13', pg_temp.kid());
select pg_temp.play('Grown', 'Men', pg_temp.kid());
select pg_temp.play('Grown', 'Men', tests.player_id('player'));

-- Rows about players in each of the six list views, of one category.
create function pg_temp.lists(cat text) returns text language sql stable as $$
  select concat_ws(',', (select count(*) from public.competition_batting_stats where team_category = cat), (select count(*) from public.competition_bowling_stats where team_category = cat),
    (select count(*) from public.competition_fielding_stats where team_category = cat), (select count(*) from public.team_batting_stats where team_category = cat and season_id is null),
    (select count(*) from public.team_bowling_stats where team_category = cat and season_id is null), (select count(*) from public.team_fielding_stats where team_category = cat and season_id is null)) $$;
create function pg_temp.kid_name() returns text language sql stable as $$ select string_agg(distinct player_name, ',') from public.career_batting_stats where player_id = pg_temp.kid() $$;
grant execute on all functions in schema pg_temp to anon, authenticated;

select tests.authenticate_as_anon();
select is(pg_temp.lists('junior'), '1,1,1,1,1,1', 'off_lists_children_by_league_and_team');
select is(pg_temp.kid_name(), 'Kid Star', 'off_shows_full_names');
select is(pg_temp.lists('senior'), '2,2,2,2,2,2', 'senior_lists_include_a_child_who_plays_up');

select tests.clear_authentication();
update public.club_settings set junior_display = 'first_name_initial';
select tests.authenticate_as_anon();
select is(pg_temp.lists('junior'), '0,0,0,0,0,0', 'level_1_has_no_lists_of_children');
select is(pg_temp.lists('senior'), '2,2,2,2,2,2', 'level_1_leaves_senior_lists_alone');
select is(pg_temp.kid_name(), 'Kid S.', 'level_1_shortens_names');
select is((select count(*)::int from public.season_batting_stats where team_category = 'junior'), 1, 'level_1_keeps_junior_statistics_as_one_list');
select tests.authenticate_as_persona('player');
select is(pg_temp.lists('junior'), '0,0,0,0,0,0', 'a_member_is_a_visitor_here');
select tests.authenticate_as_persona('scorer');
select is(pg_temp.lists('junior'), '0,0,0,0,0,0', 'so_is_a_scorer');
select tests.authenticate_as_persona('coach');
select is(pg_temp.lists('junior'), '1,1,1,1,1,1', 'a_coach_still_sees_the_lists');

select tests.clear_authentication();
update public.club_settings set junior_display = 'hidden';
select tests.authenticate_as_anon();
select is(pg_temp.lists('junior'), '0,0,0,0,0,0', 'level_2_has_no_lists_of_children');
select is(pg_temp.lists('senior'), '1,1,1,1,1,1', 'level_2_leaves_the_child_out_of_senior_lists');
select is(pg_temp.kid_name(), null, 'level_2_has_no_statistics_for_a_child');
select is((select count(*)::int from public.career_batting_totals where player_id = pg_temp.kid()), 0, 'nor_totals');
select is((select count(*)::int from public.career_bowling_totals where player_id = pg_temp.kid()), 0, 'nor_bowling_totals');
select is((select count(*)::int from public.season_batting_stats where player_id = pg_temp.kid()), 0, 'nor_season_figures');
select is((select count(*)::int from public.phase_bowling_stats where player_id = pg_temp.kid()), 0, 'nor_phases');
select is((select string_agg(distinct player_name, ',') from public.batting_scorecard where player_name like '%unior%' or player_name like 'Kid%'), 'Junior player', 'scorecards_say_junior_player');
select is((select count(*)::int from public.batting_scorecard where player_id = pg_temp.kid()), 0, 'without_a_link_to_who');

select tests.clear_authentication();
select is((select count(*)::int from public.club_settings where junior_display = 'hidden'), 1, 'the_choice_is_kept');
select throws_ok($$update public.club_settings set junior_display = 'player_number'$$, '23514', null, 'only_the_three_steps');
select * from finish();
rollback;
