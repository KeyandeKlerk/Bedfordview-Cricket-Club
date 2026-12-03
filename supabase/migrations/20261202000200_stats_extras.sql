-- Stats extras for the public pages (run rate by over, wicket breakdowns, over consistency, fielding match impact).
-- All views are security_invoker, structured columns only, names via public_player_names (junior display rule).

-- Our team's scoring by over (our batting innings only): runs and team wickets in each over number (0-based).
create view public.over_scoring_stats with (security_invoker = true) as
select m.season_id, m.competition_id, c.category as team_category, e.over_number,
       count(distinct e.innings_id)::int as innings_count,
       sum(e.runs_off_bat + e.extras_runs)::int as total_runs,
       (count(*) filter (where private.is_team_wicket(e.dismissal_type)))::int as wickets
  from public.ball_events e
  join public.innings i on i.id = e.innings_id
  join public.matches m on m.id = e.match_id
  join public.competitions c on c.id = m.competition_id
 where private.feature_enabled('analytics') and not e.is_non_delivery and i.batting_side = m.our_team_side
 group by m.season_id, m.competition_id, c.category, e.over_number;

-- A club bowler's wickets by over, dismissal type and the batting-order tier of the batter dismissed.
create view public.bowler_wicket_breakdown with (security_invoker = true) as
select bw.player_id, pp.display_name as player_name, m.season_id, c.category as team_category,
       e.over_number, e.dismissal_type,
       case when d.actual_batting_position <= 3 then 'top'
            when d.actual_batting_position <= 7 then 'middle'
            else 'tail' end as batting_tier,
       count(*)::int as wickets
  from public.ball_events e
  join public.matches m on m.id = e.match_id
  join public.competitions c on c.id = m.competition_id
  join public.public_match_players bw on bw.id = e.bowler_id
  join public.public_player_names pp on pp.id = bw.player_id
  left join public.public_match_players d on d.id = e.dismissed_player_id
 where private.feature_enabled('analytics') and private.is_bowler_wicket(e.dismissal_type) and bw.player_id is not null
 group by bw.player_id, pp.display_name, m.season_id, c.category, e.over_number, e.dismissal_type, 7;

-- Per club bowler: overs bowled with the sum and sum of squares of runs per over (consistency = 1 - sigma/mean).
create view public.bowler_over_consistency with (security_invoker = true) as
select o.player_id, pp.display_name as player_name, o.season_id, o.team_category,
       count(*)::int as overs, sum(o.runs)::int as runs_total, sum(o.runs * o.runs)::int as runs_sq_total
  from (
    select bw.player_id, m.season_id, c.category as team_category, e.innings_id, e.over_number,
           sum(private.bowler_runs(e.extras_type, e.runs_off_bat, e.extras_runs, e.noball_runs_type))::int as runs
      from public.ball_events e
      join public.matches m on m.id = e.match_id
      join public.competitions c on c.id = m.competition_id
      join public.public_match_players bw on bw.id = e.bowler_id
     where not e.is_non_delivery and bw.player_id is not null
     group by bw.player_id, m.season_id, c.category, e.innings_id, e.over_number
  ) o
  join public.public_player_names pp on pp.id = o.player_id
 where private.feature_enabled('analytics')
 group by o.player_id, pp.display_name, o.season_id, o.team_category;

-- Matches in which a club player took at least one catch / stumping / run out.
create view public.fielding_match_impact with (security_invoker = true) as
select fe.player_id, pp.display_name as player_name, fe.season_id, fe.team_category,
       count(distinct fe.match_id)::int as matches_with_dismissal
  from private.fielding_events fe
  join public.public_player_names pp on pp.id = fe.player_id
 group by fe.player_id, pp.display_name, fe.season_id, fe.team_category;

grant select on public.over_scoring_stats, public.bowler_wicket_breakdown, public.bowler_over_consistency,
  public.fielding_match_impact to anon, authenticated, service_role;
