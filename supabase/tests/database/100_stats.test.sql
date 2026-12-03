begin;
select plan(45);

-- Fixture: tests.seed_match() (see 000_setup header): a completed mini-match scored through the real RPCs.
create temp table t (k text primary key, v uuid);
grant select on t to anon, authenticated;
insert into t values ('m', tests.seed_match());
create function pg_temp.m() returns uuid language sql stable as $$ select v from t where k = 'm' $$;
-- players.id of squad member n; match_players.id of the home (h) / away (a) player at batting order n.
create function pg_temp.sq(n int) returns uuid language sql stable as $$ select tests.squad_player(pg_temp.m(), n) $$;
create function pg_temp.mp(side text, n int) returns uuid language sql stable as $$
  select tests.match_player_id(pg_temp.m(), case side when 'h' then 'home' else 'away' end::public.team_side, n) $$;
grant execute on all functions in schema pg_temp to anon, authenticated;

select tests.authenticate_as_anon();

-- ── Shape ──
select is(
  (select array_agg(c.relname::text order by c.relname) from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'v'
      and c.relname in ('batter_bowler_matchups', 'batting_scorecard', 'bowling_pair_stats', 'bowling_scorecard',
        'career_batting_stats', 'career_batting_totals', 'career_bowling_stats', 'career_bowling_totals',
        'career_fielding_stats', 'competition_batting_stats', 'competition_bowling_stats',
        'competition_fielding_stats', 'dismissal_analysis', 'live_match_state', 'partnership_stats',
        'phase_batting_stats', 'phase_bowling_stats', 'scoring_intent', 'season_batting_stats',
        'season_bowling_stats', 'season_fielding_stats')
      and has_table_privilege('anon', c.oid, 'select')
      and c.reloptions @> array['security_invoker=true']),
  array['batter_bowler_matchups', 'batting_scorecard', 'bowling_pair_stats', 'bowling_scorecard',
    'career_batting_stats', 'career_batting_totals', 'career_bowling_stats', 'career_bowling_totals',
    'career_fielding_stats', 'competition_batting_stats', 'competition_bowling_stats',
    'competition_fielding_stats', 'dismissal_analysis', 'live_match_state', 'partnership_stats',
    'phase_batting_stats', 'phase_bowling_stats', 'scoring_intent', 'season_batting_stats',
    'season_bowling_stats', 'season_fielding_stats'],
  'stats_views_exist_security_invoker_anon_readable');

-- ── Batting innings membership ──
-- P2 was run out as the NON-striker without facing a ball: one innings, one dismissal, a duck.
select is(
  (select row(innings, dismissals, not_outs, total_runs, balls_faced, ducks, average, strike_rate)::text
     from public.career_batting_stats where player_id = pg_temp.sq(2)),
  row(1, 1, 0, 0, 0, 1, 0.00::numeric, null::numeric)::text,
  'non_striker_runout_counts_innings_and_dismissal');
-- P4 stood at the non-striker end all innings and never faced: an innings, not out.
select is(
  (select row(innings, dismissals, not_outs, total_runs, balls_faced, highest_score, ducks)::text
     from public.career_batting_stats where player_id = pg_temp.sq(4)),
  row(1, 0, 1, 0, 0, 0, 0)::text,
  'not_out_without_facing_counts_innings');
-- P3 retired hurt: still not out, no dismissal; the scorecard still shows how he left.
select is(
  (select row(innings, dismissals, not_outs, total_runs, balls_faced)::text
     from public.career_batting_stats where player_id = pg_temp.sq(3)),
  row(1, 0, 1, 1, 5)::text,
  'retired_hurt_is_not_out');
select is(
  (select row(dismissal_type, not_out)::text from public.batting_scorecard where player_id = pg_temp.sq(3)),
  row('retired_hurt', true)::text,
  'retired_hurt_scorecard_shows_reason_but_not_out');
-- The 5-run penalty and the retirement are non-deliveries: P3 faced 5 balls (not 7), Opp 10 bowled 12 legal balls
-- (not 14); the penalty counts only to the team total.
select is(
  (select row(legal_balls, runs_conceded, wickets, wides, maidens)::text
     from public.bowling_scorecard where match_player_id = pg_temp.mp('a', 10) and innings_id =
       (select id from public.innings where match_id = pg_temp.m() and innings_number = 1)),
  row(12, 14, 0, 1, 0)::text,
  'penalty_not_ball_faced');
select is(
  (select row(total_runs, legal_balls, wickets, extras_wides)::text from public.live_match_state
    where match_id = pg_temp.m() and innings_number = 1),
  row(21, 24, 2, 1)::text,
  'penalty_counts_to_team_total_only');
-- Over 0 of innings 1 had a bye: still a maiden. Over 0 of innings 2 had a wide: not a maiden.
select is(
  (select maidens from public.bowling_scorecard where match_player_id = pg_temp.mp('a', 11) and innings_id =
     (select id from public.innings where match_id = pg_temp.m() and innings_number = 1)),
  1,
  'bye_does_not_break_maiden');
select is(
  (select row(h10.maidens, h11.maidens)::text
     from public.career_bowling_stats h10, public.career_bowling_stats h11
    where h10.player_id = pg_temp.sq(10) and h11.player_id = pg_temp.sq(11)),
  row(1, 0)::text,
  'bye_maiden_and_wide_no_maiden_in_career_stats');

-- ── Averages and strike rates ──
select is(
  (select row(total_runs, dismissals, average, balls_faced, strike_rate, highest_score, fours, sixes, matches)::text
     from public.career_batting_stats where player_id = pg_temp.sq(5)),
  row(2, 0, null::numeric, 6, 33.33::numeric, 2, 0, 0, 1)::text,
  'average_null_when_no_dismissals');
select is(
  (select strike_rate from public.career_batting_stats where player_id = pg_temp.sq(4)),
  null::numeric,
  'strike_rate_null_when_no_balls');
select is(
  (select average from public.career_bowling_stats where player_id = pg_temp.sq(10)),
  null::numeric,
  'bowling_average_null_when_no_wickets');
select is(
  (select row(total_runs, dismissals, average, balls_faced, strike_rate, fours, sixes, highest_score, innings)::text
     from public.career_batting_stats where player_id = pg_temp.sq(1)),
  row(11, 1, 11.00::numeric, 13, 84.62::numeric, 1, 1, 11, 1)::text,
  'batting_totals_rule_functions');
select is(
  (select row(legal_balls, runs_conceded, wickets, maidens, wides, economy, average, best_bowling_wickets, best_bowling_runs, boundaries)::text
     from public.career_bowling_stats where player_id = pg_temp.sq(11)),
  row(6, 1, 2, 0, 1, 1.00::numeric, 0.50::numeric, 2, 1, 0)::text,
  'bowling_totals_rule_functions');
select is(
  (select row(catches, caught_bowled, stumpings, run_outs, total_dismissals)::text
     from public.career_fielding_stats where player_id = pg_temp.sq(5)),
  row(1, 0, 0, 0, 1)::text,
  'fielding_catch');
select is(
  (select row(catches, caught_bowled, total_dismissals)::text from public.career_fielding_stats where player_id = pg_temp.sq(11)),
  row(0, 1, 1)::text,
  'fielding_caught_and_bowled');
-- Season, competition and career agree.
select is(
  (select row(s.total_runs, c.total_runs, t.total_runs, s.team_category)::text
     from public.season_batting_stats s, public.competition_batting_stats c, public.career_batting_totals t
    where s.player_id = pg_temp.sq(1) and c.player_id = pg_temp.sq(1) and t.player_id = pg_temp.sq(1)),
  row(11, 11, 11, 'senior')::text,
  'season_competition_career_agree');
select is(
  (select row(s.legal_balls, c.legal_balls, t.legal_balls)::text
     from public.season_bowling_stats s, public.competition_bowling_stats c, public.career_bowling_totals t
    where s.player_id = pg_temp.sq(10) and c.player_id = pg_temp.sq(10) and t.player_id = pg_temp.sq(10)),
  row(6, 6, 6)::text,
  'season_competition_career_bowling_agree');
select is(
  (select row(s.catches, c.catches)::text from public.season_fielding_stats s, public.competition_fielding_stats c
    where s.player_id = pg_temp.sq(5) and c.player_id = pg_temp.sq(5)),
  row(1, 1)::text,
  'season_competition_fielding');

-- ── Scorecards: both sides, positions, opposition ──
select is(
  (select row(runs, balls_faced, fours, sixes, dismissal_type, not_out, actual_batting_position, strike_rate, player_name)::text
     from public.batting_scorecard where match_player_id = pg_temp.mp('h', 1)),
  row(11, 13, 1, 1, 'bowled', false, 1, 84.62::numeric, 'Squad P1')::text,
  'batting_scorecard_club_row');
select is(
  (select array_agg(actual_batting_position order by actual_batting_position) from public.batting_scorecard
    where innings_id = (select id from public.innings where match_id = pg_temp.m() and innings_number = 1)),
  array[1, 2, 3, 4, 5],
  'batting_positions_follow_arrival_order');
select is(
  (select row(player_name, player_id)::text from public.bowling_scorecard
    where match_player_id = pg_temp.mp('a', 11) and innings_id = (select id from public.innings where match_id = pg_temp.m() and innings_number = 1)),
  row('Opp 11', null)::text,
  'bowling_scorecard_includes_opposition_with_display_name');
select is(
  (select count(*) from public.batting_scorecard where side = 'away'), 4::bigint, 'batting_scorecard_includes_opposition_batters');

-- ── Analytics (feature-gated) ──
select is(
  (select row(
     (select count(*) from public.batter_bowler_matchups), (select count(*) from public.phase_batting_stats),
     (select count(*) from public.phase_bowling_stats), (select count(*) from public.partnership_stats),
     (select count(*) from public.dismissal_analysis), (select count(*) from public.scoring_intent),
     (select count(*) from public.bowling_pair_stats))::text),
  row(4, 3, 2, 4, 2, 3, 1)::text,
  'analytics_rows_when_feature_on');
select is(
  (select row(count(*), min(runs), min(balls))::text from public.batter_bowler_matchups
    where batter_player_id = pg_temp.sq(1) and bowler_name = 'Opp 10'),
  row(1, 11, 6)::text,
  'matchup_values_use_rule_functions');
select tests.clear_authentication();
update public.club_entitlements set features = features || '{"analytics": false}';
select tests.authenticate_as_anon();
select is(
  (select row(
     (select count(*) from public.batter_bowler_matchups), (select count(*) from public.phase_batting_stats),
     (select count(*) from public.phase_bowling_stats), (select count(*) from public.partnership_stats),
     (select count(*) from public.dismissal_analysis), (select count(*) from public.scoring_intent),
     (select count(*) from public.bowling_pair_stats))::text),
  row(0, 0, 0, 0, 0, 0, 0)::text,
  'analytics_empty_when_feature_off');
select is((select count(*) > 0 from public.career_batting_stats), true, 'core_stats_unaffected_by_analytics_flag');
select tests.clear_authentication();
update public.club_entitlements set features = features || '{"analytics": true}';

-- ── Junior names (Review Focus 1): P3 becomes a junior ──
update public.players set is_junior = true where id = pg_temp.sq(3);
update public.club_settings set junior_display = 'first_name_initial';
select tests.authenticate_as_anon();
select is(
  (select player_name from public.batting_scorecard where match_player_id = pg_temp.mp('h', 3)),
  'Squad P.',
  'junior_name_masked_in_scorecard_for_anon');
select is(
  (select player_name from public.career_batting_stats where player_id = pg_temp.sq(3)),
  'Squad P.',
  'junior_initial_in_career_stats_for_anon');
select is(
  (select count(*) from public.partnership_stats where player1_name like '%P3%' or player2_name like '%P3%'),
  0::bigint,
  'junior_last_name_absent_from_partnerships');
select tests.clear_authentication();
update public.club_settings set junior_display = 'hidden';
select tests.authenticate_as_anon();
select is(
  (select row(player_name, player_id)::text from public.batting_scorecard where match_player_id = pg_temp.mp('h', 3)),
  row('Junior player', null)::text,
  'hidden_junior_is_anonymous_in_scorecard');
select is(
  (select count(*) from public.career_batting_stats where player_id = pg_temp.sq(3) or player_name like '%P3%'),
  0::bigint,
  'hidden_junior_absent_from_career_stats');
select is(
  (select count(*) from public.season_batting_stats where player_name like '%P3%')
  + (select count(*) from public.batter_bowler_matchups where batter_name like '%P3%')
  + (select count(*) from public.dismissal_analysis where player_name like '%P3%'),
  0::bigint,
  'hidden_junior_absent_from_season_and_analytics');
select tests.clear_authentication();
update public.club_settings set junior_display = 'full';
select tests.authenticate_as_anon();
select is(
  (select player_name from public.batting_scorecard where match_player_id = pg_temp.mp('h', 3)),
  'Squad P3',
  'full_display_shows_junior_name_when_club_allows');
select tests.clear_authentication();

-- ── Archived players keep their history ──
update public.players set archived_at = now(), is_active = false where id = pg_temp.sq(5);
update public.club_settings set junior_display = 'first_name_initial';
select tests.authenticate_as_anon();
select is(
  (select row(player_name, total_runs)::text from public.career_batting_stats where player_id = pg_temp.sq(5)),
  row('Squad P5', 2)::text,
  'archived_player_still_in_career_batting_stats');
select is(
  (select count(*) from public.season_fielding_stats where player_id = pg_temp.sq(5))
  + (select count(*) from public.competition_batting_stats where player_id = pg_temp.sq(5))
  + (select count(*) from public.scoring_intent where player_id = pg_temp.sq(5)),
  3::bigint,
  'archived_player_still_in_season_competition_analytics');
select tests.clear_authentication();
update public.players set is_junior = true, archived_at = now() where id = pg_temp.sq(1);
update public.club_settings set junior_display = 'hidden';
select tests.authenticate_as_anon();
select is(
  (select count(*) from public.career_batting_stats where player_id = pg_temp.sq(1) or player_name like '%P1%')
  + (select count(*) from public.public_player_names where id = pg_temp.sq(1)),
  0::bigint,
  'archived_hidden_junior_absent_for_anon');
select tests.clear_authentication();
update public.club_settings set junior_display = 'first_name_initial';
select tests.authenticate_as_anon();
select is(
  (select player_name from public.career_batting_stats where player_id = pg_temp.sq(1)),
  'Squad P.',
  'archived_junior_shows_initial_only');
select tests.clear_authentication();

-- ── Scorer free text is never shown to anon (final review, Important 1) ──
-- dismissal_text is rebuilt from structured fields: bowler / fielder names via public_match_players.
select tests.authenticate_as_anon();
select is(
  (select array_agg(b.dismissal_text order by i.innings_number, b.actual_batting_position)
     from public.batting_scorecard b join public.innings i on i.id = b.innings_id where b.match_id = pg_temp.m()),
  array['b Opp 11', 'run out (Opp 3)', 'retired hurt', 'not out', 'not out', 'c Squad P5 b Squad P11', 'not out',
        'c & b Squad P11', 'not out'],
  'dismissal_text_built_from_structured_fields');
select throws_ok($q$select commentary from public.ball_events limit 1$q$, '42501', null, 'anon_cannot_read_commentary');
select throws_ok($q$select end_reason from public.innings limit 1$q$, '42501', null, 'anon_cannot_read_innings_end_reason');
select tests.clear_authentication();
select tests.make_persona('player');
select tests.authenticate_as_persona('player');
select lives_ok($q$select commentary, fielder_substitute_name, penalty_reason from public.ball_events limit 1$q$,
  'authenticated_reads_commentary');
select tests.clear_authentication();

-- ── Meta: no stats view reads player names or the players table ──
select is(
  (select array_agg(v.schemaname || '.' || v.viewname order by v.viewname) from pg_views v
    where (v.schemaname = 'public' or (v.schemaname = 'private' and v.viewname in ('batting_innings', 'bowling_innings', 'fielding_events')))
      and v.viewname in ('batter_bowler_matchups', 'batting_scorecard', 'bowling_pair_stats', 'bowling_scorecard',
        'career_batting_stats', 'career_batting_totals', 'career_bowling_stats', 'career_bowling_totals',
        'career_fielding_stats', 'competition_batting_stats', 'competition_bowling_stats',
        'competition_fielding_stats', 'dismissal_analysis', 'live_match_state', 'partnership_stats',
        'phase_batting_stats', 'phase_bowling_stats', 'scoring_intent', 'season_batting_stats',
        'season_bowling_stats', 'season_fielding_stats', 'batting_innings', 'bowling_innings', 'fielding_events')
      and v.definition ~ '(public\.players\M|\mplayers\.|\mfirst_name\M|\mlast_name\M)'),
  null,
  'meta_no_view_selects_players_names');
select is(
  (select count(*) from pg_views v where v.schemaname in ('public', 'private')
    and v.viewname in ('batting_innings', 'bowling_innings', 'fielding_events')),
  3::bigint,
  'meta_base_views_present');
select ok(has_function_privilege('anon', 'private.innings_runs(uuid)', 'execute'), 'innings_runs_anon_executable');

select * from finish();
rollback;
