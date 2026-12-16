-- Teams (roadmap 2.1). A competition has stood in for a team until now. Teams become their own thing, every match belongs
-- to one, and a competition goes back to meaning a league or cup that a match may or may not be part of.
select set_config('app.source', 'migration:teams', true);

create table public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 60),
  short_name text check (short_name is null or length(btrim(short_name)) between 1 and 20),
  category text not null default 'senior' check (category in ('senior','junior')),
  age_group text check (age_group is null or length(age_group) between 1 and 12),
  sort_order int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create function private.team_key(name text)
returns text
language sql
immutable
set search_path = ''
as $$ select lower(regexp_replace(btrim(name), '\s+', ' ', 'g')) $$;
-- The index below runs as whoever writes the row.
grant execute on function private.team_key(text) to authenticated, service_role;
create unique index teams_name_category_key on public.teams (private.team_key(name), category);
create trigger teams_updated_at before update on public.teams
  for each row execute function private.set_updated_at();
-- The same rule as a competition's age group: one of the club's bands, checked when it changes.
create trigger teams_age_group_valid before insert or update of age_group on public.teams
  for each row execute function private.competitions_age_group_valid();

-- Which competitions a team plays in. Filled when a match links the two.
create table public.team_competitions (
  team_id uuid not null references public.teams(id) on delete cascade,
  competition_id uuid not null references public.competitions(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (team_id, competition_id)
);
create index team_competitions_competition_id_idx on public.team_competitions (competition_id);

alter table public.teams enable row level security;
alter table public.team_competitions enable row level security;
create policy teams_select on public.teams for select to anon, authenticated using (true);
create policy teams_insert on public.teams for insert to authenticated with check ((select private.has_capability('admin')) and (select private.club_writable()));
create policy teams_update on public.teams for update to authenticated using ((select private.has_capability('admin')) and (select private.club_writable())) with check ((select private.has_capability('admin')) and (select private.club_writable()));
create policy teams_delete on public.teams for delete to authenticated using ((select private.has_capability('admin')) and (select private.club_writable()));
create policy team_competitions_select on public.team_competitions for select to anon, authenticated using (true);
grant select on public.teams, public.team_competitions to anon, authenticated;
grant insert (name, short_name, category, age_group, sort_order, is_active),
      update (name, short_name, category, age_group, sort_order, is_active), delete on public.teams to authenticated;
grant select, insert, update, delete on public.teams, public.team_competitions to service_role;
select private.attach_audit('public.teams');
select private.attach_audit('public.team_competitions');

-- ══ Matches ═══════════════════════════════════════════════════════════════════════════════════════
alter table public.matches add column team_id uuid references public.teams(id) on delete restrict;
create index matches_team_id_idx on public.matches (team_id);
alter table public.matches alter column competition_id drop not null;
grant select (team_id) on public.matches to anon;
grant insert (team_id), update (team_id) on public.matches to authenticated;

-- The team a competition stands for: the only team entered in it, otherwise the one named after it (made if needed).
create function private.team_for_competition(competition_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  comp public.competitions;
  found uuid;
begin
  select * into comp from public.competitions c where c.id = team_for_competition.competition_id;
  if comp.id is null then
    return null;
  end if;
  select (array_agg(tc.team_id))[1] into found from public.team_competitions tc
   where tc.competition_id = comp.id having count(*) = 1;
  if found is not null then
    return found;
  end if;
  insert into public.teams (name, category, age_group)
  values (left(regexp_replace(btrim(comp.name), '\s+', ' ', 'g'), 60), comp.category,
    (select comp.age_group from public.club_settings s, jsonb_array_elements(s.age_bands) b where b ->> 'label' = comp.age_group limit 1))
  on conflict do nothing;
  select tm.id into found from public.teams tm
   where private.team_key(tm.name) = private.team_key(left(regexp_replace(btrim(comp.name), '\s+', ' ', 'g'), 60)) and tm.category = comp.category;
  return found;
end;
$$;

create function private.matches_default_team()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.team_id is null then
    new.team_id := private.team_for_competition(new.competition_id);
  end if;
  if new.team_id is null then
    perform private.raise_error('INVALID_INPUT', 'A match needs a team.');
  end if;
  return new;
end;
$$;
create trigger matches_default_team before insert on public.matches
  for each row execute function private.matches_default_team();

create function private.matches_enter_team()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.competition_id is not null then
    insert into public.team_competitions (team_id, competition_id) values (new.team_id, new.competition_id) on conflict do nothing;
  end if;
  return null;
end;
$$;
create trigger matches_enter_team after insert or update of team_id, competition_id on public.matches
  for each row execute function private.matches_enter_team();

-- A friendly has no competition to take its playing conditions from.
create or replace function private.matches_apply_defaults()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  comp public.competitions;
begin
  select * into comp from public.competitions c where c.id = new.competition_id;
  new.match_format := coalesce(new.match_format, comp.match_format, 't20');
  new.overs_per_innings := coalesce(new.overs_per_innings, comp.overs_per_innings, 20);
  new.xi_size := coalesce(new.xi_size, comp.xi_size,
    (select s.default_xi_size from public.club_settings s));
  new.last_man_stands := coalesce(new.last_man_stands, comp.last_man_stands, false);
  new.max_overs_per_bowler := coalesce(new.max_overs_per_bowler, comp.max_overs_per_bowler);
  new.free_hit_on_no_ball := coalesce(new.free_hit_on_no_ball, comp.free_hit_on_no_ball, true);
  new.scoring_mode := coalesce(new.scoring_mode,
    (select s.default_scoring_mode from public.club_settings s));
  return new;
end;
$$;

-- The move: one team per competition name and category, across seasons. Nothing else about a match changes, so it is not
-- marked as updated (calendar apps would treat every fixture as edited).
create function private.move_matches_to_teams()
returns void
language plpgsql
set search_path = ''
as $$
declare
  comp record;
  team uuid;
begin
  alter table public.matches disable trigger matches_updated_at;
  for comp in select c.id from public.competitions c join public.seasons s on s.id = c.season_id order by s.start_date desc, c.created_at desc loop
    team := private.team_for_competition(comp.id);
    insert into public.team_competitions (team_id, competition_id) values (team, comp.id) on conflict do nothing;
    update public.matches m set team_id = team where m.competition_id = comp.id and m.team_id is null;
  end loop;
  alter table public.matches enable trigger matches_updated_at;
end;
$$;
revoke all on function private.move_matches_to_teams() from public;
select private.move_matches_to_teams();
set constraints all immediate;
alter table public.matches alter column team_id set not null;

-- ══ Merging ═══════════════════════════════════════════════════════════════════════════════════════
create function private.merge_teams_impl(from_team_id uuid, into_team_id uuid)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.teams;
  b public.teams;
  moved int;
begin
  perform private.begin_rpc('merge_teams');
  if (select auth.uid()) is null then
    perform private.raise_error('NOT_AUTHENTICATED', 'Sign in required.');
  end if;
  perform private.assert_writable();
  if not private.has_capability('admin') then
    perform private.raise_error('FORBIDDEN', 'Only an admin can merge teams.');
  end if;
  if from_team_id = into_team_id then
    perform private.raise_error('INVALID_INPUT', 'Choose two different teams.');
  end if;
  perform 1 from public.teams tm where tm.id in (from_team_id, into_team_id) order by tm.id for update;
  select * into a from public.teams tm where tm.id = from_team_id;
  select * into b from public.teams tm where tm.id = into_team_id;
  if a.id is null or b.id is null then
    perform private.raise_error('NOT_FOUND', 'That team no longer exists.');
  end if;
  -- Statistics are split by senior and junior, so a merge across the two would rewrite them.
  if a.category <> b.category then
    perform private.raise_error('INVALID_INPUT', 'A senior and a junior team cannot be merged.');
  end if;
  insert into public.team_competitions (team_id, competition_id)
  select b.id, tc.competition_id from public.team_competitions tc where tc.team_id = a.id on conflict do nothing;
  update public.matches m set team_id = b.id where m.team_id = a.id;
  get diagnostics moved = row_count;
  delete from public.teams tm where tm.id = a.id;
  return moved;
end;
$$;
create function public.merge_teams(from_team_id uuid, into_team_id uuid)
returns int language sql security invoker set search_path = ''
as $$ select private.merge_teams_impl(from_team_id, into_team_id); $$;
revoke all on function private.merge_teams_impl(uuid, uuid), public.merge_teams(uuid, uuid) from public, anon;
grant execute on function private.merge_teams_impl(uuid, uuid), public.merge_teams(uuid, uuid) to authenticated;

-- ══ Senior or junior comes from the team ══════════════════════════════════════════════════════════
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
       coalesce(d.is_out, false) as is_out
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
             and not bool_or(private.breaks_maiden(o.extras_type, o.runs_off_bat, o.noball_runs_type))) q)::int as maidens
  from public.ball_events e
  join public.matches m on m.id = e.match_id
  join public.teams tm on tm.id = m.team_id
  join public.public_match_players mp on mp.id = e.bowler_id
 where not e.is_non_delivery
 group by e.innings_id, e.match_id, e.bowler_id, m.season_id, m.competition_id, tm.category,
          mp.id, mp.player_id, mp.display_name, mp.side;

create or replace view private.fielding_events with (security_invoker = true) as
select e.match_id, m.season_id, m.competition_id, tm.category as team_category, mp.player_id,
       case when e.dismissal_type = 'caught' and e.fielder_id = e.bowler_id then 'caught_bowled'
            when e.dismissal_type = 'caught' then 'catch'
            when e.dismissal_type = 'stumped' then 'stumping'
            else 'run_out' end as kind
  from public.ball_events e
  join public.matches m on m.id = e.match_id
  join public.teams tm on tm.id = m.team_id
  cross join lateral (values (e.fielder_id), (case when e.dismissal_type = 'run_out' and e.fielder2_id is distinct from e.fielder_id
                                                  then e.fielder2_id end)) f(id)
  join public.public_match_players mp on mp.id = f.id
 where e.dismissal_type in ('caught', 'stumped', 'run_out') and mp.player_id is not null;

create or replace view public.phase_batting_stats with (security_invoker = true) as
select bi.player_id, m.season_id, tm.category as team_category,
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
  join public.teams tm on tm.id = m.team_id
  join public.public_match_players bi on bi.id = e.batter_id
  join public.public_player_names pp on pp.id = bi.player_id
 where private.feature_enabled('analytics') and not e.is_non_delivery
 group by bi.player_id, m.season_id, tm.category, 4;

create or replace view public.phase_bowling_stats with (security_invoker = true) as
select bw.player_id, m.season_id, tm.category as team_category,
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
  join public.teams tm on tm.id = m.team_id
  join public.public_match_players bw on bw.id = e.bowler_id
 where private.feature_enabled('analytics') and not e.is_non_delivery and bw.player_id is not null
 group by bw.player_id, m.season_id, tm.category, 4;

create or replace view public.dismissal_analysis with (security_invoker = true) as
select bi.player_id, pp.display_name as player_name, m.season_id, tm.category as team_category,
       e.dismissal_type, count(*)::int as dismissal_count
  from public.ball_events e
  join public.matches m on m.id = e.match_id
  join public.teams tm on tm.id = m.team_id
  join public.public_match_players bi on bi.id = e.dismissed_player_id
  join public.public_player_names pp on pp.id = bi.player_id
 where private.feature_enabled('analytics') and private.is_team_wicket(e.dismissal_type)
 group by bi.player_id, pp.display_name, m.season_id, tm.category, e.dismissal_type;

create or replace view public.scoring_intent with (security_invoker = true) as
select bi.player_id, pp.display_name as player_name, m.season_id, tm.category as team_category,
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
  join public.teams tm on tm.id = m.team_id
  join public.public_match_players bi on bi.id = e.batter_id
  join public.public_player_names pp on pp.id = bi.player_id
 where private.feature_enabled('analytics') and not e.is_non_delivery
 group by bi.player_id, pp.display_name, m.season_id, tm.category;

create or replace view public.over_scoring_stats with (security_invoker = true) as
select m.season_id, m.competition_id, tm.category as team_category, e.over_number,
       count(distinct e.innings_id)::int as innings_count,
       sum(e.runs_off_bat + e.extras_runs)::int as total_runs,
       (count(*) filter (where private.is_team_wicket(e.dismissal_type)))::int as wickets
  from public.ball_events e
  join public.innings i on i.id = e.innings_id
  join public.matches m on m.id = e.match_id
  join public.teams tm on tm.id = m.team_id
 where private.feature_enabled('analytics') and not e.is_non_delivery and i.batting_side = m.our_team_side
 group by m.season_id, m.competition_id, tm.category, e.over_number;

create or replace view public.bowler_wicket_breakdown with (security_invoker = true) as
select bw.player_id, pp.display_name as player_name, m.season_id, tm.category as team_category,
       e.over_number, e.dismissal_type,
       case when d.actual_batting_position <= 3 then 'top'
            when d.actual_batting_position <= 7 then 'middle'
            else 'tail' end as batting_tier,
       count(*)::int as wickets
  from public.ball_events e
  join public.matches m on m.id = e.match_id
  join public.teams tm on tm.id = m.team_id
  join public.public_match_players bw on bw.id = e.bowler_id
  join public.public_player_names pp on pp.id = bw.player_id
  left join public.public_match_players d on d.id = e.dismissed_player_id
 where private.feature_enabled('analytics') and private.is_bowler_wicket(e.dismissal_type) and bw.player_id is not null
 group by bw.player_id, pp.display_name, m.season_id, tm.category, e.over_number, e.dismissal_type, 7;

create or replace view public.bowler_over_consistency with (security_invoker = true) as
select o.player_id, pp.display_name as player_name, o.season_id, o.team_category,
       count(*)::int as overs, sum(o.runs)::int as runs_total, sum(o.runs * o.runs)::int as runs_sq_total
  from (
    select bw.player_id, m.season_id, tm.category as team_category, ov.innings_id, ov.over_number, ov.runs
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
      join public.teams tm on tm.id = m.team_id
      join public.public_match_players bw on bw.id = ov.bowler_id
     where bw.player_id is not null
  ) o
  join public.public_player_names pp on pp.id = o.player_id
 where private.feature_enabled('analytics')
 group by o.player_id, pp.display_name, o.season_id, o.team_category;


create or replace function private.save_selection_impl(match_id uuid, picks jsonb)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  m public.matches;
  cat text;
  require_mem boolean;
  pk jsonb;
  pid uuid;
  pos int;
  rl text;
  reason text;
  pl public.players;
  seen uuid[] := array[]::uuid[];
  n int := 0;
  r record;
begin
  perform private.begin_rpc('save_selection');
  if uid is null then
    perform private.raise_error('NOT_AUTHENTICATED', 'Sign in required.');
  end if;
  if not (select private.has_capability('coach')) then
    perform private.raise_error('FORBIDDEN', 'Only coaches can save selections.');
  end if;
  perform private.assert_writable('team_management');
  select * into m from public.matches x where x.id = save_selection_impl.match_id for update;
  if not found then
    perform private.raise_error('NOT_FOUND', 'Match not found.');
  end if;
  if m.status in ('completed','abandoned','cancelled') then
    perform private.raise_error('MATCH_COMPLETED', 'This match is finished.');
  elsif m.status <> 'upcoming' then
    perform private.raise_error('MATCH_STARTED', 'This match has already started.');
  end if;
  if picks is null or jsonb_typeof(picks) <> 'array' or jsonb_array_length(picks) > 30 then
    perform private.raise_error('INVALID_INPUT', 'picks must be an array of at most 30 entries.');
  end if;
  select tm.category into cat from public.teams tm where tm.id = m.team_id;
  select s.require_membership_for_selection and private.feature_enabled('memberships') into require_mem from public.club_settings s limit 1;

  for pk in select * from jsonb_array_elements(picks) loop
    begin
      pid := (pk ->> 'player_id')::uuid;
      pos := (pk ->> 'position')::int;
    exception when others then
      perform private.raise_error('INVALID_INPUT', 'Invalid player_id or position.');
    end;
    rl := coalesce(pk ->> 'role', 'player');
    reason := nullif(btrim(coalesce(pk ->> 'override_reason', '')), '');
    if pid is null or pid = any (seen) or rl not in ('player','reserve','12th_man')
       or (pos is not null and pos not between 1 and 15) then
      perform private.raise_error('INVALID_INPUT', 'Invalid or duplicate pick.');
    end if;
    seen := seen || pid;
    select * into pl from public.players x where x.id = pid;
    if not found or not pl.is_active or pl.archived_at is not null or pl.is_junior <> (cat = 'junior') then
      perform private.raise_error('INVALID_INPUT', 'A picked player is not eligible for this competition.');
    end if;
    if require_mem and reason is null and not private.has_active_membership(pid) then
      perform private.raise_error('MEMBERSHIP_REQUIRED', 'A picked player has no active membership; give an override reason.');
    end if;
    insert into public.selections as s (match_id, player_id, status, position, role, override_reason, selected_by)
    values (m.id, pid, 'selected', pos, rl, reason, uid)
    on conflict on constraint selections_pkey do update
      set position = excluded.position, role = excluded.role, override_reason = excluded.override_reason,
          selected_by = uid,
          -- A coach may re-pick a withdrawn player; they go back to selected and must be announced again.
          status = case when s.status = 'withdrawn' then 'selected' else s.status end,
          announced_at = case when s.status = 'withdrawn' then null else s.announced_at end,
          withdrawn_at = case when s.status = 'withdrawn' then null else s.withdrawn_at end,
          withdrawn_reason = case when s.status = 'withdrawn' then null else s.withdrawn_reason end,
          withdrawal_kind = case when s.status = 'withdrawn' then null else s.withdrawal_kind end,
          withdrawn_by = case when s.status = 'withdrawn' then null else s.withdrawn_by end,
          confirmed_at = case when s.status = 'withdrawn' then null else s.confirmed_at end,
          confirmed_by = case when s.status = 'withdrawn' then null else s.confirmed_by end;
    n := n + 1;
  end loop;

  -- Un-picked rows: never-announced ones disappear; announced ones are marked withdrawn and the player (and
  -- guardians) told. The key carries the announcement's version (announced_at), so each removal of a distinct
  -- announcement notifies once.
  delete from public.selections s
   where s.match_id = m.id and s.announced_at is null and s.player_id <> all (seen);
  for r in
    update public.selections s
       set status = 'withdrawn', withdrawn_at = now(), withdrawn_reason = 'Removed by coach',
           withdrawal_kind = 'coach', withdrawn_by = uid
     where s.match_id = m.id and s.player_id <> all (seen) and s.status in ('selected','confirmed')
    returning s.player_id, s.announced_at
  loop
    perform private.notify_player(r.player_id, 'selection_removed', 'Selection change',
      'You are no longer in the selected team for an upcoming match.',
      jsonb_build_object('match_id', m.id, 'player_id', r.player_id),
      'selection_removed:' || m.id || ':' || r.player_id || ':'
        || (extract(epoch from r.announced_at) * 1000000)::bigint);
  end loop;
  return n;
end;
$$;
