-- Deferred minors (database side), part 3: stats views.

-- ══ Phase boundaries scale with the innings length ════════════════════════════════════════════════
-- Powerplay = the first 30% of the overs, middle = up to 75%, death = the rest. For a 20-over innings that is the
-- old T20 split (overs 0-5, 6-14, 15-19); a 50-over innings gets 0-14, 15-37, 38-49.
create function private.over_phase(over_number int, total_overs int)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when over_number < ceil(total_overs * 0.30) then 'powerplay'
              when over_number < ceil(total_overs * 0.75) then 'middle'
              else 'death' end;
$$;
grant execute on function private.over_phase(int, int) to anon, authenticated, service_role;

create or replace view public.phase_batting_stats with (security_invoker = true) as
select bi.player_id, m.season_id, c.category as team_category,
       private.over_phase(e.over_number, coalesce(i.total_overs_override, m.overs_per_innings)) as phase,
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
  join public.innings i on i.id = e.innings_id
  join public.matches m on m.id = e.match_id
  join public.competitions c on c.id = m.competition_id
  join public.public_match_players bi on bi.id = e.batter_id
  join public.public_player_names pp on pp.id = bi.player_id
 where private.feature_enabled('analytics') and not e.is_non_delivery
 group by bi.player_id, m.season_id, c.category, 4;

create or replace view public.phase_bowling_stats with (security_invoker = true) as
select bw.player_id, m.season_id, c.category as team_category,
       private.over_phase(e.over_number, coalesce(i.total_overs_override, m.overs_per_innings)) as phase,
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
  join public.innings i on i.id = e.innings_id
  join public.matches m on m.id = e.match_id
  join public.competitions c on c.id = m.competition_id
  join public.public_match_players bw on bw.id = e.bowler_id
 where private.feature_enabled('analytics') and not e.is_non_delivery and bw.player_id is not null
 group by bw.player_id, m.season_id, c.category, 4;

-- ══ Opposition bowlers with the same name no longer merge ═════════════════════════════════════════
-- Opposition bowlers have no player_id, so two different "J Smith"s from different clubs shared one row. Rows are
-- now also keyed by the opposing club (opponent_id, NULL for club bowlers); two same-named bowlers of one club
-- in different matches still merge (a name is all the scorer records).
create or replace view public.batter_bowler_matchups with (security_invoker = true) as
select bi.player_id as batter_player_id, pp.display_name as batter_name,
       bw.player_id as bowler_player_id, bw.display_name as bowler_name,
       (count(*) filter (where private.counts_as_ball_faced(e.extras_type, e.is_non_delivery)))::int as balls,
       sum(e.runs_off_bat)::int as runs,
       (count(*) filter (where e.dismissed_player_id = e.batter_id and private.is_bowler_wicket(e.dismissal_type)))::int
         as dismissals,
       (count(*) filter (where e.is_boundary_four or e.is_boundary_six))::int as boundaries,
       round(100.0 * sum(e.runs_off_bat)
             / nullif(count(*) filter (where private.counts_as_ball_faced(e.extras_type, e.is_non_delivery)), 0), 1)
         as strike_rate,
       case when bw.player_id is null then m.opponent_id end as opponent_id
  from public.ball_events e
  join public.matches m on m.id = e.match_id
  join public.public_match_players bi on bi.id = e.batter_id
  join public.public_player_names pp on pp.id = bi.player_id
  join public.public_match_players bw on bw.id = e.bowler_id
 where private.feature_enabled('analytics') and not e.is_non_delivery
 group by bi.player_id, pp.display_name, bw.player_id, bw.display_name,
          case when bw.player_id is null then m.opponent_id end;

-- ══ Partnerships are per wicket ═══════════════════════════════════════════════════════════════════
-- Grouping by pair alone merged two stands by the same pair in one innings (e.g. a retired-hurt batter returning
-- after other wickets). A partnership is now (innings, wicket number, pair); wicket_number = team wickets down + 1
-- when the stand began (the dismissal ball belongs to the stand it ends).
create or replace view public.partnership_stats with (security_invoker = true) as
with ev as (
  select e.innings_id, e.sequence_number, e.batter_id, e.non_striker_id, e.runs_off_bat, e.extras_runs, e.extras_type,
         e.is_non_delivery,
         1 + coalesce(count(*) filter (where private.is_team_wicket(e.dismissal_type))
                        over (partition by e.innings_id order by e.sequence_number
                              rows between unbounded preceding and 1 preceding), 0)::int as wicket_no
    from public.ball_events e
)
select least(sb.player_id, ns.player_id) as player1_id,
       greatest(sb.player_id, ns.player_id) as player2_id,
       min(case when sb.player_id < ns.player_id then p1.display_name else p2.display_name end) as player1_name,
       min(case when sb.player_id < ns.player_id then p2.display_name else p1.display_name end) as player2_name,
       e.innings_id,
       sum(e.runs_off_bat + e.extras_runs)::int as partnership_runs,
       (count(*) filter (where private.is_legal_delivery(e.extras_type, e.is_non_delivery)))::int as partnership_balls,
       round(100.0 * sum(e.runs_off_bat + e.extras_runs)
             / nullif(count(*) filter (where private.is_legal_delivery(e.extras_type, e.is_non_delivery)), 0), 1)
         as strike_rate,
       e.wicket_no as wicket_number
  from ev e
  join public.public_match_players sb on sb.id = e.batter_id
  join public.public_match_players ns on ns.id = e.non_striker_id
  join public.public_player_names p1 on p1.id = sb.player_id
  join public.public_player_names p2 on p2.id = ns.player_id
 where private.feature_enabled('analytics') and not e.is_non_delivery
 group by least(sb.player_id, ns.player_id), greatest(sb.player_id, ns.player_id), e.innings_id, e.wicket_no;

-- ══ Name source: archived players without any match appearance are not listed ═════════════════════
create or replace function private.player_names_rows()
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
     and ((p.is_active and p.archived_at is null)
          or exists (select 1 from public.match_players mp where mp.player_id = p.id));
$$;

-- ══ bowler_over_consistency: complete single-bowler overs only ════════════════════════════════════
-- When the bowler changed mid-over each bowler used to get a part-over with part of the runs, which skews the
-- consistency measure. Only overs bowled in full (6 legal balls) by ONE bowler count now; split overs and an
-- unfinished last over are left out.
create or replace view public.bowler_over_consistency with (security_invoker = true) as
select o.player_id, pp.display_name as player_name, o.season_id, o.team_category,
       count(*)::int as overs, sum(o.runs)::int as runs_total, sum(o.runs * o.runs)::int as runs_sq_total
  from (
    select bw.player_id, m.season_id, c.category as team_category, ov.innings_id, ov.over_number, ov.runs
      from (
        select e.innings_id, e.match_id, e.over_number, (array_agg(e.bowler_id))[1] as bowler_id,
               sum(private.bowler_runs(e.extras_type, e.runs_off_bat, e.extras_runs, e.noball_runs_type))::int as runs
          from public.ball_events e
         where not e.is_non_delivery
         group by e.innings_id, e.match_id, e.over_number
        having count(distinct e.bowler_id) = 1
           and count(*) filter (where private.is_legal_delivery(e.extras_type, e.is_non_delivery)) = 6
      ) ov
      join public.matches m on m.id = ov.match_id
      join public.competitions c on c.id = m.competition_id
      join public.public_match_players bw on bw.id = ov.bowler_id
     where bw.player_id is not null
  ) o
  join public.public_player_names pp on pp.id = o.player_id
 where private.feature_enabled('analytics')
 group by o.player_id, pp.display_name, o.season_id, o.team_category;
