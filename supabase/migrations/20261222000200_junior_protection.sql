-- How children appear to visitors is one choice with three steps, club_settings.junior_display:
--   full                 off: full names, and junior teams and leagues list their players like senior ones
--   first_name_initial   level 1: "Kid S.", and no list of players by junior team or league (those show ages)
--   hidden               level 2: "Junior player" on scorecards and team sheets; in no list, profile or statistic
-- New clubs start with everything shown. A club that is running (it has an admin) keeps the choice it has.
alter table public.club_settings alter column junior_display set default 'full';
update public.club_settings set junior_display = 'full' where not exists (select 1 from public.user_roles where role = 'admin');

-- Coaches and admins always see the lists: they need them, and can see the players' details anyway.
create function private.hide_junior_lists()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select c.junior_display from public.club_settings c limit 1), 'hidden') <> 'full'
     and not private.has_capability('coach');
$$;
revoke execute on function private.hide_junior_lists() from public;
grant execute on function private.hide_junior_lists() to anon, authenticated, service_role;

create or replace view public.competition_batting_stats with (security_invoker = true) as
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
   and not (bi.team_category = 'junior' and (select private.hide_junior_lists()))
 group by bi.player_id, pp.display_name, bi.competition_id, bi.team_category;

create or replace view public.competition_bowling_stats with (security_invoker = true) as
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
   and not (bo.team_category = 'junior' and (select private.hide_junior_lists()))
 group by bo.player_id, pp.display_name, bo.competition_id, bo.team_category;

create or replace view public.competition_fielding_stats with (security_invoker = true) as
select fe.player_id, pp.display_name as player_name, fe.competition_id, fe.team_category, count(distinct fe.match_id)::int as matches,
       (count(*) filter (where fe.kind = 'catch'))::int as catches,
       (count(*) filter (where fe.kind = 'caught_bowled'))::int as caught_bowled,
       (count(*) filter (where fe.kind = 'stumping'))::int as stumpings,
       (count(*) filter (where fe.kind = 'run_out'))::int as run_outs,
       count(*)::int as total_dismissals
  from private.fielding_events fe
  join public.public_player_names pp on pp.id = fe.player_id
 where not (fe.team_category = 'junior' and (select private.hide_junior_lists()))
 group by fe.player_id, pp.display_name, fe.competition_id, fe.team_category;

create or replace view public.team_batting_stats with (security_invoker = true) as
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
   and not (bi.team_category = 'junior' and (select private.hide_junior_lists()))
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
   and not (bi.team_category = 'junior' and (select private.hide_junior_lists()))
 group by bi.player_id, pp.display_name, bi.team_id, bi.team_category;

create or replace view public.team_bowling_stats with (security_invoker = true) as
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
   and not (bo.team_category = 'junior' and (select private.hide_junior_lists()))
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
   and not (bo.team_category = 'junior' and (select private.hide_junior_lists()))
 group by bo.player_id, pp.display_name, bo.team_id, bo.team_category;

create or replace view public.team_fielding_stats with (security_invoker = true) as
select fe.player_id, pp.display_name as player_name, fe.team_id, fe.season_id, fe.team_category, count(distinct fe.match_id)::int as matches,
       (count(*) filter (where fe.kind = 'catch'))::int as catches,
       (count(*) filter (where fe.kind = 'caught_bowled'))::int as caught_bowled,
       (count(*) filter (where fe.kind = 'stumping'))::int as stumpings,
       (count(*) filter (where fe.kind = 'run_out'))::int as run_outs,
       count(*)::int as total_dismissals
  from private.fielding_events fe
  join public.public_player_names pp on pp.id = fe.player_id
 where not (fe.team_category = 'junior' and (select private.hide_junior_lists()))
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
 where not (fe.team_category = 'junior' and (select private.hide_junior_lists()))
 group by fe.player_id, pp.display_name, fe.team_id, fe.team_category;
