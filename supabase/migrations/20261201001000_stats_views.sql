-- Stats views: scorecards, live state, career / season / competition stats and gated analytics.
--
-- Every view is SECURITY INVOKER and built on the shared rule functions (private.is_legal_delivery,
-- counts_as_ball_faced, is_bowler_wicket, is_team_wicket, bowler_runs, breaks_maiden, innings_runs), so the SQL
-- and lib/cricket/engine.ts agree. Rules (design 7.4):
--   * batting innings: a player has one if he is striker, non-striker or dismissed in the innings (not only
--     balls faced). Not out = no team-wicket dismissal (retired hurt is not out). average = runs / dismissals
--     and strike_rate = 100 * runs / balls faced, both NULL when the divisor is 0.
--   * bowling: balls = legal deliveries, runs = sum(bowler_runs), wickets = bowler wickets, maiden = a completed
--     6-legal-ball over by that bowler with no ball that breaks a maiden (a bye / leg-bye does not),
--     economy = runs / overs and average = runs / wickets, NULL when 0 balls / 0 wickets.
--   * penalty / retirement events (is_non_delivery) are never a ball faced or bowled; penalty runs count to the
--     team total only.
--   * career / season / competition stats are club-side players only (match_players.player_id not null).
--
-- Names (Review Focus 1): nothing here reads public.players. Scorecards take names from public.public_match_players
-- (junior display rule applied; a hidden junior is 'Junior player' with player_id NULL, opposition players
-- carry their typed display_name). Career / season / competition / analytics join public.public_player_names
-- (archived / inactive players included, hidden juniors excluded). Both are security_invoker views over SECURITY DEFINER row sources, so anon works.
--
-- Column names follow the views these replace (lib/stats/types.ts). Changes P2 should know about:
--   * batting_scorecard.nickname is always NULL (players has no nickname column any more).
--   * opposition_name is the opposing club's name for the match (opponents.canonical_name), on every row; the
--     opposition player's own name is player_name.
--   * strike_rate is NULL (was 0) with no balls faced; fifties counts 50-99 only (hundreds counts 100+).
--   * extras_* in live_match_state are runs (was a count of balls); wickets are team wickets (no retired hurt).
--   * batter_bowler_matchups.dismissals counts wickets credited to the bowler (not run outs).
--   * new: not_out on batting_scorecard, average on every bowling stats view, team_category kept everywhere.
-- Analytics views return no rows while the club's 'analytics' entitlement is off (spec 7.12).

grant execute on function private.innings_runs(uuid) to anon, authenticated, service_role;

-- Name source for historical stats: like public.public_players but archived players are kept (their records
-- stay), and inactive players are kept only when they have match history (match_players), so a never-activated
-- dependant is not exposed. Same junior display rule; hidden juniors are excluded. Names only.
create function private.player_names_rows()
returns table (id uuid, display_name text, is_junior boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with s as (select junior_display from public.club_settings limit 1)
  select p.id,
         case when p.is_junior and (select junior_display from s) = 'first_name_initial'
                then p.first_name || ' ' || left(p.last_name, 1) || '.'
              else p.first_name || ' ' || p.last_name end,
         p.is_junior
    from public.players p
   where not (p.is_junior and (select junior_display from s) = 'hidden')
     and (p.is_active or exists (select 1 from public.match_players mp where mp.player_id = p.id));
$$;
grant execute on function private.player_names_rows() to anon, authenticated, service_role;

create view public.public_player_names with (security_invoker = true) as
  select id, display_name, is_junior from private.player_names_rows();
grant select on public.public_player_names to anon, authenticated, service_role;

-- ── Base views (private: read only through the public views below) ──────────
-- One row per batter appearance in an innings: striker, non-striker or dismissed. actual_batting_position falls
-- back to the order the batters first came to the crease (striker before non-striker on the same ball).
create view private.batting_innings with (security_invoker = true) as
with seen as (
  select x.innings_id, x.mp_id, min(x.pos_key) as first_key
    from (select e.innings_id, e.batter_id as mp_id, e.sequence_number * 2 as pos_key from public.ball_events e
          union all
          select e.innings_id, e.non_striker_id, e.sequence_number * 2 + 1 from public.ball_events e
          union all
          select e.innings_id, e.dismissed_player_id, e.sequence_number * 2 + 1 from public.ball_events e
           where e.dismissed_player_id is not null) x
   group by x.innings_id, x.mp_id
)
select s.innings_id, i.match_id, m.season_id, m.competition_id, c.category as team_category,
       mp.id as match_player_id, mp.player_id, mp.display_name as player_name, mp.side,
       mp.is_captain, mp.is_keeper,
       coalesce(mp.actual_batting_position,
                (row_number() over (partition by s.innings_id order by s.first_key))::int) as actual_batting_position,
       b.runs, b.balls_faced, b.fours, b.sixes,
       d.dismissal_type, coalesce(d.dismissal_text, 'not out') as dismissal_text,
       coalesce(d.is_out, false) as is_out
  from seen s
  join public.innings i on i.id = s.innings_id
  join public.matches m on m.id = i.match_id
  join public.competitions c on c.id = m.competition_id
  join public.public_match_players mp on mp.id = s.mp_id
  cross join lateral (
    select coalesce(sum(e.runs_off_bat), 0)::int as runs,
           (count(*) filter (where private.counts_as_ball_faced(e.extras_type, e.is_non_delivery)))::int as balls_faced,
           (count(*) filter (where e.is_boundary_four))::int as fours,
           (count(*) filter (where e.is_boundary_six))::int as sixes
      from public.ball_events e
     where e.innings_id = s.innings_id and e.batter_id = s.mp_id) b
  left join lateral (
    -- dismissal_text is rebuilt from structured fields only (names via public_match_players, a substitute
    -- fielder is just "sub"): scorer free text (commentary, substitute names) is never shown to anon and is not
    -- even referenced here, because anon has no column privilege on it.
    select e.dismissal_type,
           case e.dismissal_type
             when 'bowled' then 'b ' || bw.display_name
             when 'caught' then
               case when e.fielder_id = e.bowler_id then 'c & b ' || bw.display_name
                    else 'c ' || coalesce(f1.display_name, 'sub') || ' b ' || bw.display_name end
             when 'lbw' then 'lbw b ' || bw.display_name
             when 'stumped' then 'st ' || coalesce(f1.display_name, 'sub') || ' b ' || bw.display_name
             when 'hit_wicket' then 'hit wicket b ' || bw.display_name
             when 'run_out' then 'run out ('
               || coalesce(f1.display_name, 'sub')
               || coalesce('/' || f2.display_name, '')
               || ')'
             when 'handled_ball' then 'handled the ball'
             when 'obstructing_field' then 'obstructing the field'
             when 'timed_out' then 'timed out'
             when 'retired_hurt' then 'retired hurt'
             when 'retired_out' then 'retired out'
           end as dismissal_text,
           private.is_team_wicket(e.dismissal_type) as is_out
      from public.ball_events e
      left join public.public_match_players bw on bw.id = e.bowler_id
      left join public.public_match_players f1 on f1.id = e.fielder_id
      left join public.public_match_players f2 on f2.id = e.fielder2_id
     where e.innings_id = s.innings_id and e.dismissed_player_id = s.mp_id
     order by private.is_team_wicket(e.dismissal_type) desc, e.sequence_number desc
     limit 1) d on true;

-- One row per bowler per innings (deliveries only; a bowler who only appears on a penalty / retirement event
-- has no row). maidens: overs the bowler completed with 6 legal balls and no ball that breaks a maiden.
create view private.bowling_innings with (security_invoker = true) as
select e.innings_id, e.match_id, m.season_id, m.competition_id, c.category as team_category,
       mp.id as match_player_id, mp.player_id, mp.display_name as player_name, mp.side,
       (count(*) filter (where private.is_legal_delivery(e.extras_type, e.is_non_delivery)))::int as legal_balls,
       coalesce(sum(private.bowler_runs(e.extras_type, e.runs_off_bat, e.extras_runs, e.noball_runs_type)), 0)::int
         as runs_conceded,
       (count(*) filter (where private.is_bowler_wicket(e.dismissal_type)))::int as wickets,
       (count(*) filter (where e.extras_type = 'wide'))::int as wides,
       (count(*) filter (where e.extras_type = 'no_ball'))::int as no_balls,
       (count(*) filter (where e.is_boundary_four or e.is_boundary_six))::int as boundaries,
       (select count(*) from (
          select 1 from public.ball_events o
           where o.innings_id = e.innings_id and o.bowler_id = e.bowler_id and not o.is_non_delivery
           group by o.over_number
          having count(*) filter (where private.is_legal_delivery(o.extras_type, o.is_non_delivery)) = 6
             and not bool_or(private.breaks_maiden(o.extras_type, o.runs_off_bat, o.noball_runs_type))) q)::int as maidens
  from public.ball_events e
  join public.matches m on m.id = e.match_id
  join public.competitions c on c.id = m.competition_id
  join public.public_match_players mp on mp.id = e.bowler_id
 where not e.is_non_delivery
 group by e.innings_id, e.match_id, e.bowler_id, m.season_id, m.competition_id, c.category,
          mp.id, mp.player_id, mp.display_name, mp.side;

-- One row per fielding dismissal credited to a club player (catch, caught and bowled, stumping, run out).
create view private.fielding_events with (security_invoker = true) as
select e.match_id, m.season_id, m.competition_id, c.category as team_category, mp.player_id,
       case when e.dismissal_type = 'caught' and e.fielder_id = e.bowler_id then 'caught_bowled'
            when e.dismissal_type = 'caught' then 'catch'
            when e.dismissal_type = 'stumped' then 'stumping'
            else 'run_out' end as kind
  from public.ball_events e
  join public.matches m on m.id = e.match_id
  join public.competitions c on c.id = m.competition_id
  join public.public_match_players mp on mp.id = e.fielder_id
 where e.dismissal_type in ('caught', 'stumped', 'run_out') and mp.player_id is not null;

grant select on private.batting_innings, private.bowling_innings, private.fielding_events
  to anon, authenticated, service_role;

-- ── Scorecards ──────────────────────────────────────────────────────────────
create view public.batting_scorecard with (security_invoker = true) as
select bi.innings_id, bi.match_id, bi.match_player_id, bi.player_id,
       o.canonical_name as opposition_name,
       bi.actual_batting_position, bi.is_captain, bi.is_keeper, bi.side, bi.player_name,
       null::text as nickname,
       bi.runs, bi.balls_faced, bi.fours, bi.sixes,
       bi.dismissal_type::text as dismissal_type, bi.dismissal_text,
       not bi.is_out as not_out,
       round(100.0 * bi.runs / nullif(bi.balls_faced, 0), 2) as strike_rate
  from private.batting_innings bi
  join public.matches m on m.id = bi.match_id
  join public.opponents o on o.id = m.opponent_id;

create view public.bowling_scorecard with (security_invoker = true) as
select bo.innings_id, bo.match_id, bo.match_player_id, bo.player_id,
       o.canonical_name as opposition_name,
       bo.side, bo.player_name, bo.team_category,
       bo.legal_balls, bo.runs_conceded, bo.wickets, bo.wides, bo.no_balls, bo.maidens, bo.boundaries,
       round(bo.runs_conceded / nullif(bo.legal_balls / 6.0, 0), 2) as economy
  from private.bowling_innings bo
  join public.matches m on m.id = bo.match_id
  join public.opponents o on o.id = m.opponent_id;

-- Latest scoring state of every innings. total_runs = private.innings_runs (the figure complete_match uses);
-- extras_* are runs by type (a no-ball's bye runs are in extras_no_balls).
create view public.live_match_state with (security_invoker = true) as
select i.id as innings_id, i.match_id, i.innings_number, i.batting_side, i.status,
       private.innings_runs(i.id) as total_runs,
       coalesce(t.wickets, 0) as wickets,
       coalesce(t.legal_balls, 0) as legal_balls,
       coalesce(t.wides, 0) as extras_wides,
       coalesce(t.no_balls, 0) as extras_no_balls,
       coalesce(t.byes, 0) as extras_byes,
       coalesce(t.leg_byes, 0) as extras_leg_byes,
       l.batter_id as current_striker_id,
       l.non_striker_id as current_non_striker_id,
       l.bowler_id as current_bowler_id,
       coalesce(m.free_hit_on_no_ball and f.last_was_no_ball, false) as next_ball_is_free_hit
  from public.innings i
  join public.matches m on m.id = i.match_id
  left join lateral (
    select (count(*) filter (where private.is_team_wicket(e.dismissal_type)))::int as wickets,
           (count(*) filter (where private.is_legal_delivery(e.extras_type, e.is_non_delivery)))::int as legal_balls,
           (coalesce(sum(e.extras_runs) filter (where e.extras_type = 'wide'), 0))::int as wides,
           (coalesce(sum(e.extras_runs) filter (where e.extras_type = 'no_ball'), 0))::int as no_balls,
           (coalesce(sum(e.extras_runs) filter (where e.extras_type = 'bye'), 0))::int as byes,
           (coalesce(sum(e.extras_runs) filter (where e.extras_type = 'leg_bye'), 0))::int as leg_byes
      from public.ball_events e where e.innings_id = i.id) t on true
  left join lateral (
    select e.batter_id, e.non_striker_id, e.bowler_id
      from public.ball_events e where e.innings_id = i.id
     order by e.sequence_number desc limit 1) l on true
  left join lateral (
    select e.extras_type = 'no_ball' as last_was_no_ball
      from public.ball_events e
     where e.innings_id = i.id and not e.is_non_delivery and e.extras_type is distinct from 'wide'
     order by e.sequence_number desc limit 1) f on true;

-- ── Season / competition / career stats (club-side players, hidden juniors excluded) ──
create view public.season_batting_stats with (security_invoker = true) as
select bi.player_id, pp.display_name as player_name, bi.season_id, bi.team_category, count(distinct bi.match_id)::int as matches,
       count(*)::int as innings,
       (count(*) filter (where not bi.is_out))::int as not_outs,
       sum(bi.runs)::int as total_runs,
       max(bi.runs) as highest_score,
       (count(*) filter (where bi.runs between 50 and 99))::int as fifties,
       (count(*) filter (where bi.runs >= 100))::int as hundreds,
       (count(*) filter (where bi.runs = 0 and bi.is_out))::int as ducks,
       sum(bi.fours)::int as fours,
       sum(bi.sixes)::int as sixes,
       sum(bi.balls_faced)::int as balls_faced,
       (count(*) filter (where bi.is_out))::int as dismissals,
       round(sum(bi.runs)::numeric / nullif(count(*) filter (where bi.is_out), 0), 2) as average,
       round(100.0 * sum(bi.runs) / nullif(sum(bi.balls_faced), 0), 2) as strike_rate
  from private.batting_innings bi
  join public.public_player_names pp on pp.id = bi.player_id
 where bi.player_id is not null
 group by bi.player_id, pp.display_name, bi.season_id, bi.team_category;

create view public.competition_batting_stats with (security_invoker = true) as
select bi.player_id, pp.display_name as player_name, bi.competition_id, bi.team_category, count(distinct bi.match_id)::int as matches,
       count(*)::int as innings,
       (count(*) filter (where not bi.is_out))::int as not_outs,
       sum(bi.runs)::int as total_runs,
       max(bi.runs) as highest_score,
       (count(*) filter (where bi.runs between 50 and 99))::int as fifties,
       (count(*) filter (where bi.runs >= 100))::int as hundreds,
       (count(*) filter (where bi.runs = 0 and bi.is_out))::int as ducks,
       sum(bi.fours)::int as fours,
       sum(bi.sixes)::int as sixes,
       sum(bi.balls_faced)::int as balls_faced,
       (count(*) filter (where bi.is_out))::int as dismissals,
       round(sum(bi.runs)::numeric / nullif(count(*) filter (where bi.is_out), 0), 2) as average,
       round(100.0 * sum(bi.runs) / nullif(sum(bi.balls_faced), 0), 2) as strike_rate
  from private.batting_innings bi
  join public.public_player_names pp on pp.id = bi.player_id
 where bi.player_id is not null
 group by bi.player_id, pp.display_name, bi.competition_id, bi.team_category;

create view public.career_batting_stats with (security_invoker = true) as
select bi.player_id, pp.display_name as player_name, bi.team_category, count(distinct bi.match_id)::int as matches,
       count(*)::int as innings,
       (count(*) filter (where not bi.is_out))::int as not_outs,
       sum(bi.runs)::int as total_runs,
       max(bi.runs) as highest_score,
       (count(*) filter (where bi.runs between 50 and 99))::int as fifties,
       (count(*) filter (where bi.runs >= 100))::int as hundreds,
       (count(*) filter (where bi.runs = 0 and bi.is_out))::int as ducks,
       sum(bi.fours)::int as fours,
       sum(bi.sixes)::int as sixes,
       sum(bi.balls_faced)::int as balls_faced,
       (count(*) filter (where bi.is_out))::int as dismissals,
       round(sum(bi.runs)::numeric / nullif(count(*) filter (where bi.is_out), 0), 2) as average,
       round(100.0 * sum(bi.runs) / nullif(sum(bi.balls_faced), 0), 2) as strike_rate
  from private.batting_innings bi
  join public.public_player_names pp on pp.id = bi.player_id
 where bi.player_id is not null
 group by bi.player_id, pp.display_name, bi.team_category;

create view public.season_bowling_stats with (security_invoker = true) as
select bo.player_id, pp.display_name as player_name, bo.season_id, bo.team_category, count(distinct bo.match_id)::int as matches,
       sum(bo.legal_balls)::int as legal_balls,
       sum(bo.runs_conceded)::int as runs_conceded,
       sum(bo.wickets)::int as wickets,
       sum(bo.maidens)::int as maidens,
       (array_agg(bo.wickets order by bo.wickets desc, bo.runs_conceded asc))[1] as best_bowling_wickets,
       (array_agg(bo.runs_conceded order by bo.wickets desc, bo.runs_conceded asc))[1] as best_bowling_runs,
       sum(bo.wides)::int as wides,
       sum(bo.no_balls)::int as no_balls,
       sum(bo.boundaries)::int as boundaries,
       round(sum(bo.runs_conceded) / nullif(sum(bo.legal_balls) / 6.0, 0), 2) as economy,
       round(sum(bo.runs_conceded)::numeric / nullif(sum(bo.wickets), 0), 2) as average
  from private.bowling_innings bo
  join public.public_player_names pp on pp.id = bo.player_id
 where bo.player_id is not null
 group by bo.player_id, pp.display_name, bo.season_id, bo.team_category;

create view public.competition_bowling_stats with (security_invoker = true) as
select bo.player_id, pp.display_name as player_name, bo.competition_id, bo.team_category, count(distinct bo.match_id)::int as matches,
       sum(bo.legal_balls)::int as legal_balls,
       sum(bo.runs_conceded)::int as runs_conceded,
       sum(bo.wickets)::int as wickets,
       sum(bo.maidens)::int as maidens,
       (array_agg(bo.wickets order by bo.wickets desc, bo.runs_conceded asc))[1] as best_bowling_wickets,
       (array_agg(bo.runs_conceded order by bo.wickets desc, bo.runs_conceded asc))[1] as best_bowling_runs,
       sum(bo.wides)::int as wides,
       sum(bo.no_balls)::int as no_balls,
       sum(bo.boundaries)::int as boundaries,
       round(sum(bo.runs_conceded) / nullif(sum(bo.legal_balls) / 6.0, 0), 2) as economy,
       round(sum(bo.runs_conceded)::numeric / nullif(sum(bo.wickets), 0), 2) as average
  from private.bowling_innings bo
  join public.public_player_names pp on pp.id = bo.player_id
 where bo.player_id is not null
 group by bo.player_id, pp.display_name, bo.competition_id, bo.team_category;

create view public.career_bowling_stats with (security_invoker = true) as
select bo.player_id, pp.display_name as player_name, bo.team_category, count(distinct bo.match_id)::int as matches,
       sum(bo.legal_balls)::int as legal_balls,
       sum(bo.runs_conceded)::int as runs_conceded,
       sum(bo.wickets)::int as wickets,
       sum(bo.maidens)::int as maidens,
       (array_agg(bo.wickets order by bo.wickets desc, bo.runs_conceded asc))[1] as best_bowling_wickets,
       (array_agg(bo.runs_conceded order by bo.wickets desc, bo.runs_conceded asc))[1] as best_bowling_runs,
       sum(bo.wides)::int as wides,
       sum(bo.no_balls)::int as no_balls,
       sum(bo.boundaries)::int as boundaries,
       round(sum(bo.runs_conceded) / nullif(sum(bo.legal_balls) / 6.0, 0), 2) as economy,
       round(sum(bo.runs_conceded)::numeric / nullif(sum(bo.wickets), 0), 2) as average
  from private.bowling_innings bo
  join public.public_player_names pp on pp.id = bo.player_id
 where bo.player_id is not null
 group by bo.player_id, pp.display_name, bo.team_category;

create view public.season_fielding_stats with (security_invoker = true) as
select fe.player_id, pp.display_name as player_name, fe.season_id, fe.team_category, count(distinct fe.match_id)::int as matches,
       (count(*) filter (where fe.kind = 'catch'))::int as catches,
       (count(*) filter (where fe.kind = 'caught_bowled'))::int as caught_bowled,
       (count(*) filter (where fe.kind = 'stumping'))::int as stumpings,
       (count(*) filter (where fe.kind = 'run_out'))::int as run_outs,
       count(*)::int as total_dismissals
  from private.fielding_events fe
  join public.public_player_names pp on pp.id = fe.player_id
 group by fe.player_id, pp.display_name, fe.season_id, fe.team_category;

create view public.competition_fielding_stats with (security_invoker = true) as
select fe.player_id, pp.display_name as player_name, fe.competition_id, fe.team_category, count(distinct fe.match_id)::int as matches,
       (count(*) filter (where fe.kind = 'catch'))::int as catches,
       (count(*) filter (where fe.kind = 'caught_bowled'))::int as caught_bowled,
       (count(*) filter (where fe.kind = 'stumping'))::int as stumpings,
       (count(*) filter (where fe.kind = 'run_out'))::int as run_outs,
       count(*)::int as total_dismissals
  from private.fielding_events fe
  join public.public_player_names pp on pp.id = fe.player_id
 group by fe.player_id, pp.display_name, fe.competition_id, fe.team_category;

create view public.career_fielding_stats with (security_invoker = true) as
select fe.player_id, pp.display_name as player_name, fe.team_category, count(distinct fe.match_id)::int as matches,
       (count(*) filter (where fe.kind = 'catch'))::int as catches,
       (count(*) filter (where fe.kind = 'caught_bowled'))::int as caught_bowled,
       (count(*) filter (where fe.kind = 'stumping'))::int as stumpings,
       (count(*) filter (where fe.kind = 'run_out'))::int as run_outs,
       count(*)::int as total_dismissals
  from private.fielding_events fe
  join public.public_player_names pp on pp.id = fe.player_id
 group by fe.player_id, pp.display_name, fe.team_category;

-- Career totals across team categories (one row per player).
create view public.career_batting_totals with (security_invoker = true) as
select bi.player_id, pp.display_name as player_name, count(distinct bi.match_id)::int as matches,
       count(*)::int as innings,
       (count(*) filter (where not bi.is_out))::int as not_outs,
       sum(bi.runs)::int as total_runs,
       max(bi.runs) as highest_score,
       (count(*) filter (where bi.runs between 50 and 99))::int as fifties,
       (count(*) filter (where bi.runs >= 100))::int as hundreds,
       (count(*) filter (where bi.runs = 0 and bi.is_out))::int as ducks,
       sum(bi.fours)::int as fours,
       sum(bi.sixes)::int as sixes,
       sum(bi.balls_faced)::int as balls_faced,
       (count(*) filter (where bi.is_out))::int as dismissals,
       round(sum(bi.runs)::numeric / nullif(count(*) filter (where bi.is_out), 0), 2) as average,
       round(100.0 * sum(bi.runs) / nullif(sum(bi.balls_faced), 0), 2) as strike_rate
  from private.batting_innings bi
  join public.public_player_names pp on pp.id = bi.player_id
 where bi.player_id is not null
 group by bi.player_id, pp.display_name;

create view public.career_bowling_totals with (security_invoker = true) as
select bo.player_id, pp.display_name as player_name, count(distinct bo.match_id)::int as matches,
       sum(bo.legal_balls)::int as legal_balls,
       sum(bo.runs_conceded)::int as runs_conceded,
       sum(bo.wickets)::int as wickets,
       sum(bo.maidens)::int as maidens,
       (array_agg(bo.wickets order by bo.wickets desc, bo.runs_conceded asc))[1] as best_bowling_wickets,
       (array_agg(bo.runs_conceded order by bo.wickets desc, bo.runs_conceded asc))[1] as best_bowling_runs,
       sum(bo.wides)::int as wides,
       sum(bo.no_balls)::int as no_balls,
       sum(bo.boundaries)::int as boundaries,
       round(sum(bo.runs_conceded) / nullif(sum(bo.legal_balls) / 6.0, 0), 2) as economy,
       round(sum(bo.runs_conceded)::numeric / nullif(sum(bo.wickets), 0), 2) as average
  from private.bowling_innings bo
  join public.public_player_names pp on pp.id = bo.player_id
 where bo.player_id is not null
 group by bo.player_id, pp.display_name;

-- ── Analytics (spec 7.12: no rows while the club's 'analytics' entitlement is off) ──
-- Phases use absolute T20 over numbers: powerplay = overs 0-5, middle = 6-14, death = 15+.

-- Per (club batter, bowler) career aggregate. dismissals = wickets credited to that bowler.
create view public.batter_bowler_matchups with (security_invoker = true) as
select bi.player_id as batter_player_id, pp.display_name as batter_name,
       bw.player_id as bowler_player_id, bw.display_name as bowler_name,
       (count(*) filter (where private.counts_as_ball_faced(e.extras_type, e.is_non_delivery)))::int as balls,
       sum(e.runs_off_bat)::int as runs,
       (count(*) filter (where e.dismissed_player_id = e.batter_id and private.is_bowler_wicket(e.dismissal_type)))::int
         as dismissals,
       (count(*) filter (where e.is_boundary_four or e.is_boundary_six))::int as boundaries,
       round(100.0 * sum(e.runs_off_bat)
             / nullif(count(*) filter (where private.counts_as_ball_faced(e.extras_type, e.is_non_delivery)), 0), 1)
         as strike_rate
  from public.ball_events e
  join public.public_match_players bi on bi.id = e.batter_id
  join public.public_player_names pp on pp.id = bi.player_id
  join public.public_match_players bw on bw.id = e.bowler_id
 where private.feature_enabled('analytics') and not e.is_non_delivery
 group by bi.player_id, pp.display_name, bw.player_id, bw.display_name;

create view public.phase_batting_stats with (security_invoker = true) as
select bi.player_id, m.season_id, c.category as team_category,
       case when e.over_number <= 5 then 'powerplay' when e.over_number <= 14 then 'middle' else 'death' end as phase,
       (count(*) filter (where private.counts_as_ball_faced(e.extras_type, e.is_non_delivery)))::int as balls,
       sum(e.runs_off_bat)::int as runs,
       (count(*) filter (where e.dismissed_player_id = e.batter_id and private.is_team_wicket(e.dismissal_type)))::int
         as dismissals,
       (count(*) filter (where e.runs_off_bat = 0 and private.counts_as_ball_faced(e.extras_type, e.is_non_delivery)))::int
         as dot_balls,
       (count(*) filter (where e.is_boundary_four or e.is_boundary_six))::int as boundaries,
       round(100.0 * sum(e.runs_off_bat)
             / nullif(count(*) filter (where private.counts_as_ball_faced(e.extras_type, e.is_non_delivery)), 0), 1)
         as strike_rate
  from public.ball_events e
  join public.matches m on m.id = e.match_id
  join public.competitions c on c.id = m.competition_id
  join public.public_match_players bi on bi.id = e.batter_id
  join public.public_player_names pp on pp.id = bi.player_id
 where private.feature_enabled('analytics') and not e.is_non_delivery
 group by bi.player_id, m.season_id, c.category, 4;

create view public.phase_bowling_stats with (security_invoker = true) as
select bw.player_id, m.season_id, c.category as team_category,
       case when e.over_number <= 5 then 'powerplay' when e.over_number <= 14 then 'middle' else 'death' end as phase,
       (count(*) filter (where private.is_legal_delivery(e.extras_type, e.is_non_delivery)))::int as legal_balls,
       sum(private.bowler_runs(e.extras_type, e.runs_off_bat, e.extras_runs, e.noball_runs_type))::int as runs_conceded,
       (count(*) filter (where private.is_bowler_wicket(e.dismissal_type)))::int as wickets,
       (count(*) filter (where private.is_legal_delivery(e.extras_type, e.is_non_delivery)
                           and private.bowler_runs(e.extras_type, e.runs_off_bat, e.extras_runs, e.noball_runs_type) = 0))::int
         as dot_balls,
       (count(*) filter (where e.is_boundary_four or e.is_boundary_six))::int as boundaries,
       round(sum(private.bowler_runs(e.extras_type, e.runs_off_bat, e.extras_runs, e.noball_runs_type))
             / nullif((count(*) filter (where private.is_legal_delivery(e.extras_type, e.is_non_delivery))) / 6.0, 0), 2)
         as economy
  from public.ball_events e
  join public.matches m on m.id = e.match_id
  join public.competitions c on c.id = m.competition_id
  join public.public_match_players bw on bw.id = e.bowler_id
 where private.feature_enabled('analytics') and not e.is_non_delivery and bw.player_id is not null
 group by bw.player_id, m.season_id, c.category, 4;

-- Partnerships between two club batters in an innings: runs (bat + extras, no penalties) and legal balls
-- while that pair was at the crease. (player1_id < player2_id, so (A,B) and (B,A) are one row.)
create view public.partnership_stats with (security_invoker = true) as
select least(sb.player_id, ns.player_id) as player1_id,
       greatest(sb.player_id, ns.player_id) as player2_id,
       min(case when sb.player_id < ns.player_id then p1.display_name else p2.display_name end) as player1_name,
       min(case when sb.player_id < ns.player_id then p2.display_name else p1.display_name end) as player2_name,
       e.innings_id,
       sum(e.runs_off_bat + e.extras_runs)::int as partnership_runs,
       (count(*) filter (where private.is_legal_delivery(e.extras_type, e.is_non_delivery)))::int as partnership_balls,
       round(100.0 * sum(e.runs_off_bat + e.extras_runs)
             / nullif(count(*) filter (where private.is_legal_delivery(e.extras_type, e.is_non_delivery)), 0), 1)
         as strike_rate
  from public.ball_events e
  join public.public_match_players sb on sb.id = e.batter_id
  join public.public_match_players ns on ns.id = e.non_striker_id
  join public.public_player_names p1 on p1.id = sb.player_id
  join public.public_player_names p2 on p2.id = ns.player_id
 where private.feature_enabled('analytics') and not e.is_non_delivery
 group by least(sb.player_id, ns.player_id), greatest(sb.player_id, ns.player_id), e.innings_id;

-- How club batters got out (team wickets only; retired hurt is not a dismissal).
create view public.dismissal_analysis with (security_invoker = true) as
select bi.player_id, pp.display_name as player_name, m.season_id, c.category as team_category,
       e.dismissal_type, count(*)::int as dismissal_count
  from public.ball_events e
  join public.matches m on m.id = e.match_id
  join public.competitions c on c.id = m.competition_id
  join public.public_match_players bi on bi.id = e.dismissed_player_id
  join public.public_player_names pp on pp.id = bi.player_id
 where private.feature_enabled('analytics') and private.is_team_wicket(e.dismissal_type)
 group by bi.player_id, pp.display_name, m.season_id, c.category, e.dismissal_type;

-- Per club batter per season: balls faced (named legal_balls as before; wides are not faced) by run bucket.
create view public.scoring_intent with (security_invoker = true) as
select bi.player_id, pp.display_name as player_name, m.season_id, c.category as team_category,
       (count(*) filter (where private.counts_as_ball_faced(e.extras_type, e.is_non_delivery)))::int as legal_balls,
       (count(*) filter (where e.runs_off_bat = 0 and private.counts_as_ball_faced(e.extras_type, e.is_non_delivery)))::int
         as dots,
       (count(*) filter (where e.runs_off_bat = 1))::int as singles,
       (count(*) filter (where e.runs_off_bat = 2))::int as twos,
       (count(*) filter (where e.runs_off_bat = 3))::int as threes,
       (count(*) filter (where e.is_boundary_four))::int as fours,
       (count(*) filter (where e.is_boundary_six))::int as sixes
  from public.ball_events e
  join public.matches m on m.id = e.match_id
  join public.competitions c on c.id = m.competition_id
  join public.public_match_players bi on bi.id = e.batter_id
  join public.public_player_names pp on pp.id = bi.player_id
 where private.feature_enabled('analytics') and not e.is_non_delivery
 group by bi.player_id, pp.display_name, m.season_id, c.category;

-- Two club bowlers who both bowled in an innings: combined figures.
create view public.bowling_pair_stats with (security_invoker = true) as
select b1.player_id as player1_id, b2.player_id as player2_id,
       p1.display_name as player1_name, p2.display_name as player2_name,
       b1.innings_id, b1.match_id,
       b1.legal_balls + b2.legal_balls as combined_balls,
       b1.runs_conceded + b2.runs_conceded as combined_runs,
       b1.wickets + b2.wickets as combined_wickets,
       round((b1.runs_conceded + b2.runs_conceded) / nullif((b1.legal_balls + b2.legal_balls) / 6.0, 0), 2)
         as combined_economy
  from private.bowling_innings b1
  join private.bowling_innings b2 on b2.innings_id = b1.innings_id and b2.player_id > b1.player_id
  join public.public_player_names p1 on p1.id = b1.player_id
  join public.public_player_names p2 on p2.id = b2.player_id
 where private.feature_enabled('analytics') and b1.legal_balls > 0 and b2.legal_balls > 0;

-- ── Grants ──────────────────────────────────────────────────────────────────
grant select on
  public.batting_scorecard, public.bowling_scorecard, public.live_match_state,
  public.season_batting_stats, public.season_bowling_stats, public.season_fielding_stats,
  public.competition_batting_stats, public.competition_bowling_stats, public.competition_fielding_stats,
  public.career_batting_stats, public.career_bowling_stats, public.career_fielding_stats,
  public.career_batting_totals, public.career_bowling_totals,
  public.batter_bowler_matchups, public.phase_batting_stats, public.phase_bowling_stats,
  public.partnership_stats, public.dismissal_analysis, public.scoring_intent, public.bowling_pair_stats
  to anon, authenticated, service_role;
