-- Statistics per team (roadmap 2.3). The innings views gain team_id as their last column; nothing that reads them changes.
create or replace view private.batting_innings with (security_invoker = true) as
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
select s.innings_id, i.match_id, m.season_id, m.competition_id, tm.category as team_category,
       mp.id as match_player_id, mp.player_id, mp.display_name as player_name, mp.side,
       mp.is_captain, mp.is_keeper,
       coalesce(mp.actual_batting_position,
                (row_number() over (partition by s.innings_id order by s.first_key))::int) as actual_batting_position,
       b.runs, b.balls_faced, b.fours, b.sixes,
       d.dismissal_type, coalesce(d.dismissal_text, 'not out') as dismissal_text,
       coalesce(d.is_out, false) as is_out, m.team_id
  from seen s
  join public.innings i on i.id = s.innings_id
  join public.matches m on m.id = i.match_id
  join public.teams tm on tm.id = m.team_id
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

create or replace view private.bowling_innings with (security_invoker = true) as
select e.innings_id, e.match_id, m.season_id, m.competition_id, tm.category as team_category,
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
             and not bool_or(private.breaks_maiden(o.extras_type, o.runs_off_bat, o.noball_runs_type))) q)::int as maidens, m.team_id
  from public.ball_events e
  join public.matches m on m.id = e.match_id
  join public.teams tm on tm.id = m.team_id
  join public.public_match_players mp on mp.id = e.bowler_id
 where not e.is_non_delivery
 group by e.innings_id, e.match_id, e.bowler_id, m.season_id, m.competition_id, tm.category, m.team_id,
          mp.id, mp.player_id, mp.display_name, mp.side;

create or replace view private.fielding_events with (security_invoker = true) as
select e.match_id, m.season_id, m.competition_id, tm.category as team_category, mp.player_id,
       case when e.dismissal_type = 'caught' and e.fielder_id = e.bowler_id then 'caught_bowled'
            when e.dismissal_type = 'caught' then 'catch'
            when e.dismissal_type = 'stumped' then 'stumping'
            else 'run_out' end as kind, m.team_id
  from public.ball_events e
  join public.matches m on m.id = e.match_id
  join public.teams tm on tm.id = m.team_id
  cross join lateral (values (e.fielder_id), (case when e.dismissal_type = 'run_out' and e.fielder2_id is distinct from e.fielder_id
                                                  then e.fielder2_id end)) f(id)
  join public.public_match_players mp on mp.id = f.id
 where e.dismissal_type in ('caught', 'stumped', 'run_out') and mp.player_id is not null;

-- One row per player, team and season, and one per player and team over all seasons (season_id null; a match always has one).
-- Two plain groupings, not grouping sets: the planner pushes a team or season filter into these, but not into those.
create view public.team_batting_stats with (security_invoker = true) as
select bi.player_id, pp.display_name as player_name, bi.team_id, bi.season_id, bi.team_category, count(distinct bi.match_id)::int as matches,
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
 group by bi.player_id, pp.display_name, bi.team_id, bi.team_category, bi.season_id
union all
select bi.player_id, pp.display_name as player_name, bi.team_id, null::uuid as season_id, bi.team_category, count(distinct bi.match_id)::int as matches,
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
 group by bi.player_id, pp.display_name, bi.team_id, bi.team_category;

create view public.team_bowling_stats with (security_invoker = true) as
select bo.player_id, pp.display_name as player_name, bo.team_id, bo.season_id, bo.team_category, count(distinct bo.match_id)::int as matches,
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
 group by bo.player_id, pp.display_name, bo.team_id, bo.team_category, bo.season_id
union all
select bo.player_id, pp.display_name as player_name, bo.team_id, null::uuid as season_id, bo.team_category, count(distinct bo.match_id)::int as matches,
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
 group by bo.player_id, pp.display_name, bo.team_id, bo.team_category;

create view public.team_fielding_stats with (security_invoker = true) as
select fe.player_id, pp.display_name as player_name, fe.team_id, fe.season_id, fe.team_category, count(distinct fe.match_id)::int as matches,
       (count(*) filter (where fe.kind = 'catch'))::int as catches,
       (count(*) filter (where fe.kind = 'caught_bowled'))::int as caught_bowled,
       (count(*) filter (where fe.kind = 'stumping'))::int as stumpings,
       (count(*) filter (where fe.kind = 'run_out'))::int as run_outs,
       count(*)::int as total_dismissals
  from private.fielding_events fe
  join public.public_player_names pp on pp.id = fe.player_id
 group by fe.player_id, pp.display_name, fe.team_id, fe.team_category, fe.season_id
union all
select fe.player_id, pp.display_name as player_name, fe.team_id, null::uuid as season_id, fe.team_category, count(distinct fe.match_id)::int as matches,
       (count(*) filter (where fe.kind = 'catch'))::int as catches,
       (count(*) filter (where fe.kind = 'caught_bowled'))::int as caught_bowled,
       (count(*) filter (where fe.kind = 'stumping'))::int as stumpings,
       (count(*) filter (where fe.kind = 'run_out'))::int as run_outs,
       count(*)::int as total_dismissals
  from private.fielding_events fe
  join public.public_player_names pp on pp.id = fe.player_id
 group by fe.player_id, pp.display_name, fe.team_id, fe.team_category;

grant select on public.team_batting_stats, public.team_bowling_stats, public.team_fielding_stats to anon, authenticated, service_role;
revoke insert, update, delete, truncate on public.team_batting_stats, public.team_bowling_stats, public.team_fielding_stats from anon, authenticated;
