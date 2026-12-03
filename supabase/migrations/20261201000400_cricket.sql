-- Cricket: matches, match_players, innings, ball_events, integrity constraints, shared rule functions.
-- Writes to everything except upcoming-fixture metadata go through scoring RPCs (SECURITY DEFINER, later tasks).

-- ── Shared rule functions (pure; mirrored by lib/cricket/engine.ts, parity fixtures in
--    supabase/tests/fixtures/cricket_rules.json) ─────────────────────────────
-- A legal delivery counts towards the over's six balls: not a wide, not a no-ball, not a non-delivery
-- event (penalty, retirement, timed out).
create function private.is_legal_delivery(extras_type public.extras_type, is_non_delivery boolean)
returns boolean
language sql
immutable
parallel safe
set search_path = ''
as $$
  select not coalesce(is_non_delivery, false)
     and coalesce(extras_type not in ('wide', 'no_ball', 'penalty'), true);
$$;

-- The batter faces every delivery except wides; non-deliveries are never faced (a no-ball is faced).
create function private.counts_as_ball_faced(extras_type public.extras_type, is_non_delivery boolean)
returns boolean
language sql
immutable
parallel safe
set search_path = ''
as $$
  select not coalesce(is_non_delivery, false)
     and coalesce(extras_type not in ('wide', 'penalty'), true);
$$;

-- Wickets credited to the bowler.
create function private.is_bowler_wicket(dismissal_type public.dismissal_type)
returns boolean
language sql
immutable
parallel safe
set search_path = ''
as $$
  select coalesce(dismissal_type in ('bowled', 'caught', 'lbw', 'stumped', 'hit_wicket'), false);
$$;

-- Wickets that fall for the team: every dismissal except retired_hurt (the batter may return).
create function private.is_team_wicket(dismissal_type public.dismissal_type)
returns boolean
language sql
immutable
parallel safe
set search_path = ''
as $$
  select coalesce(dismissal_type <> 'retired_hurt', false);
$$;

-- Runs charged to the bowler: bat runs plus wides and no-ball extras. Byes, leg-byes and penalty runs are not
-- charged. For a no-ball whose runs were byes/leg-byes (noball_runs_type), extras_runs holds the 1-run
-- no-ball penalty plus those byes, and only the no-ball penalty (1) is charged.
create function private.bowler_runs(
  extras_type public.extras_type, runs_off_bat int, extras_runs int, noball_runs_type text default null)
returns int
language sql
immutable
parallel safe
set search_path = ''
as $$
  select case
    when extras_type = 'penalty' then 0
    when extras_type in ('bye', 'leg_bye') then runs_off_bat
    when extras_type = 'no_ball' and noball_runs_type in ('bye', 'leg_bye') then runs_off_bat + least(extras_runs, 1)
    else runs_off_bat + extras_runs
  end;
$$;

-- A delivery breaks a maiden if the bowler conceded off the bat, a wide or a no-ball (MCC Laws: byes and
-- leg-byes do not). Penalty runs are not the bowler's.
create function private.breaks_maiden(
  extras_type public.extras_type, runs_off_bat int, noball_runs_type text default null)
returns boolean
language sql
immutable
parallel safe
set search_path = ''
as $$
  select runs_off_bat > 0 or coalesce(extras_type in ('wide', 'no_ball'), false);
$$;

grant execute on function
  private.is_legal_delivery(public.extras_type, boolean),
  private.counts_as_ball_faced(public.extras_type, boolean),
  private.is_bowler_wicket(public.dismissal_type),
  private.is_team_wicket(public.dismissal_type),
  private.bowler_runs(public.extras_type, int, int, text),
  private.breaks_maiden(public.extras_type, int, text)
  to anon, authenticated, service_role;

-- ── matches ─────────────────────────────────────────────────────────────────
create table public.matches (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons(id) on delete restrict,
  competition_id uuid not null references public.competitions(id) on delete restrict,
  opponent_id uuid not null references public.opponents(id) on delete restrict,
  ground_id uuid references public.grounds(id) on delete restrict,
  match_date timestamptz not null,
  our_team_side public.team_side not null default 'home',
  -- The next five are filled from the competition / club settings at insert when null (trigger below).
  match_format public.match_format not null,
  scoring_mode text not null check (scoring_mode in ('club','professional')),
  overs_per_innings int not null check (overs_per_innings between 1 and 100),
  xi_size int not null check (xi_size between 2 and 15),
  last_man_stands boolean not null,
  max_overs_per_bowler int check (max_overs_per_bowler is null or max_overs_per_bowler > 0),
  free_hit_on_no_ball boolean not null default true,
  status public.match_status not null default 'upcoming',
  toss_won_by public.team_side,
  toss_decision public.toss_decision,
  result_type public.match_result_type,
  winning_side public.team_side,
  margin_runs int check (margin_runs is null or margin_runs >= 0),
  margin_wickets int check (margin_wickets is null or margin_wickets >= 0),
  result_text text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((toss_won_by is null) = (toss_decision is null))
);
create index matches_season_id_idx on public.matches (season_id);
create index matches_competition_id_idx on public.matches (competition_id);
create index matches_opponent_id_idx on public.matches (opponent_id);
create index matches_ground_id_idx on public.matches (ground_id);
create index matches_created_by_idx on public.matches (created_by);
create index matches_match_date_idx on public.matches (match_date desc);

create function private.matches_apply_defaults()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  comp public.competitions;
begin
  select * into comp from public.competitions c where c.id = new.competition_id;
  new.match_format := coalesce(new.match_format, comp.match_format);
  new.overs_per_innings := coalesce(new.overs_per_innings, comp.overs_per_innings);
  new.xi_size := coalesce(new.xi_size, comp.xi_size,
    (select s.default_xi_size from public.club_settings s));
  new.last_man_stands := coalesce(new.last_man_stands, comp.last_man_stands);
  new.max_overs_per_bowler := coalesce(new.max_overs_per_bowler, comp.max_overs_per_bowler);
  new.scoring_mode := coalesce(new.scoring_mode,
    (select s.default_scoring_mode from public.club_settings s));
  return new;
end;
$$;
create trigger matches_defaults before insert on public.matches
  for each row execute function private.matches_apply_defaults();
create trigger matches_created_by before insert on public.matches
  for each row execute function private.set_created_by();
create trigger matches_updated_at before update on public.matches
  for each row execute function private.set_updated_at();

-- ── innings ─────────────────────────────────────────────────────────────────
create table public.innings (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  innings_number int not null check (innings_number between 1 and 4),
  batting_side public.team_side not null,
  status public.innings_status not null default 'pending',
  target int check (target is null or target >= 0),
  bonus_runs int not null default 0,
  is_dls boolean not null default false,
  end_reason text,
  total_overs_override int check (total_overs_override is null or total_overs_override between 1 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (match_id, innings_number),
  unique (id, match_id)
);
create trigger innings_updated_at before update on public.innings
  for each row execute function private.set_updated_at();

-- ── match_players (THE ID BOUNDARY: ball_events reference match_players.id, never players.id) ──
create table public.match_players (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  side public.team_side not null,
  player_id uuid references public.players(id) on delete restrict,
  display_name text check (display_name is null or length(btrim(display_name)) > 0),
  batting_order int check (batting_order is null or batting_order > 0),
  actual_batting_position int check (actual_batting_position is null or actual_batting_position > 0),
  is_captain boolean not null default false,
  is_keeper boolean not null default false,
  is_substitute boolean not null default false,
  created_at timestamptz not null default now(),
  -- display_name is only for opposition players (no players row); club players are named via players, so the
  -- junior display rule cannot be bypassed through free text.
  check ((player_id is null) = (display_name is not null))
);
create index match_players_match_id_idx on public.match_players (match_id);
create index match_players_player_id_idx on public.match_players (player_id);
create unique index match_players_one_player_per_match on public.match_players (match_id, player_id)
  where player_id is not null;
create unique index match_players_one_captain on public.match_players (match_id, side) where is_captain;
create unique index match_players_one_keeper on public.match_players (match_id, side) where is_keeper;

-- ── ball_events ─────────────────────────────────────────────────────────────
create table public.ball_events (
  id uuid primary key default gen_random_uuid(),  -- client-generated for offline replay idempotency
  innings_id uuid not null,
  match_id uuid not null,
  sequence_number int not null check (sequence_number >= 1),
  over_number int not null check (over_number >= 0),            -- 0-indexed
  ball_in_over int not null check (ball_in_over between 0 and 99), -- 0-indexed, includes wides/no-balls
  batter_id uuid not null references public.match_players(id) on delete restrict,
  non_striker_id uuid not null references public.match_players(id) on delete restrict,
  bowler_id uuid not null references public.match_players(id) on delete restrict,
  runs_off_bat int not null default 0 check (runs_off_bat between 0 and 7),
  extras_type public.extras_type,
  extras_runs int not null default 0 check (extras_runs between 0 and 7),
  noball_runs_type text check (noball_runs_type in ('bat','bye','leg_bye')),
  is_boundary_four boolean not null default false,
  is_boundary_six boolean not null default false,
  is_non_delivery boolean not null default false,
  dismissal_type public.dismissal_type,
  dismissed_player_id uuid references public.match_players(id) on delete restrict,
  fielder_id uuid references public.match_players(id) on delete restrict,
  fielder_substitute_name text,
  fielder2_id uuid references public.match_players(id) on delete restrict,
  fielder2_substitute_name text,
  penalty_reason text,
  penalty_to_fielding boolean not null default false,
  -- Tier 2 (professional scoring) annotations
  wagon_x real,
  wagon_y real,
  pitch_length text,
  pitch_line text,
  shot_type text,
  bowling_type text,
  execution_quality text,
  decision_quality text,
  commentary text,
  created_at timestamptz not null default now(),
  unique (innings_id, sequence_number),
  -- The innings must belong to the same match as the ball.
  constraint ball_events_innings_match_fk foreign key (innings_id, match_id)
    references public.innings (id, match_id) on delete cascade,
  constraint ball_batter_not_non_striker check (batter_id <> non_striker_id),
  constraint boundary_mutually_exclusive check (not (is_boundary_four and is_boundary_six)),
  constraint fielder_xor_substitute check (not (fielder_id is not null and fielder_substitute_name is not null)),
  constraint fielder2_xor_substitute check (not (fielder2_id is not null and fielder2_substitute_name is not null)),
  constraint dismissed_requires_type check ((dismissed_player_id is null) = (dismissal_type is null)),
  constraint ball_extras_runs_need_type check (extras_runs = 0 or extras_type is not null),
  constraint ball_wide_no_bat_runs check (not (extras_type = 'wide' and runs_off_bat > 0)),
  constraint ball_penalty_is_non_delivery check (extras_type is distinct from 'penalty' or is_non_delivery),
  constraint ball_noball_runs_type_only_no_ball check (noball_runs_type is null or extras_type = 'no_ball'),
  constraint ball_wide_dismissal_restriction
    check (not (extras_type = 'wide' and dismissal_type is not null
      and dismissal_type not in ('run_out', 'stumped', 'hit_wicket', 'obstructing_field', 'handled_ball'))),
  constraint ball_no_ball_dismissal_restriction
    check (not (extras_type = 'no_ball' and dismissal_type is not null
      and dismissal_type not in ('run_out', 'obstructing_field', 'handled_ball'))),
  constraint ball_bye_legbye_dismissal_restriction
    check (not (extras_type in ('bye', 'leg_bye') and dismissal_type in ('caught', 'bowled', 'lbw', 'hit_wicket'))),
  constraint ball_fielder_required_for_dismissal
    check (not (dismissal_type in ('caught', 'stumped', 'run_out') and fielder_id is null and fielder_substitute_name is null)),
  constraint ball_boundary_four_runs_match check (not (is_boundary_four and runs_off_bat <> 4)),
  constraint ball_boundary_six_runs_match check (not (is_boundary_six and runs_off_bat <> 6)),
  constraint chk_wagon_x check (wagon_x is null or wagon_x between -1.0 and 1.0),
  constraint chk_wagon_y check (wagon_y is null or wagon_y between -1.0 and 1.0),
  constraint chk_pitch_length check (pitch_length is null or pitch_length in
    ('full_toss', 'yorker', 'full', 'good_length', 'short', 'bouncer')),
  constraint chk_pitch_line check (pitch_line is null or pitch_line in
    ('wide_outside_off', 'outside_off', 'off_stump', 'middle', 'leg_stump', 'outside_leg')),
  constraint chk_shot_type check (shot_type is null or shot_type in
    ('drive', 'cut', 'pull', 'sweep', 'glance', 'block', 'leave', 'slog', 'ramp')),
  constraint chk_bowling_type check (bowling_type is null or bowling_type in
    ('right_arm_fast', 'right_arm_medium', 'left_arm_fast', 'left_arm_medium',
     'right_arm_off_spin', 'right_arm_leg_spin', 'left_arm_orthodox', 'left_arm_chinaman')),
  constraint chk_execution_quality check (execution_quality is null or execution_quality in ('excellent', 'good', 'poor')),
  constraint chk_decision_quality check (decision_quality is null or decision_quality in ('good', 'poor'))
);
-- (innings_id, sequence_number) unique index covers the composite FK; the rest need their own.
create index ball_events_match_id_idx on public.ball_events (match_id);
create index ball_events_batter_id_idx on public.ball_events (batter_id);
create index ball_events_non_striker_id_idx on public.ball_events (non_striker_id);
create index ball_events_bowler_id_idx on public.ball_events (bowler_id);
create index ball_events_dismissed_player_id_idx on public.ball_events (dismissed_player_id);
create index ball_events_fielder_id_idx on public.ball_events (fielder_id);
create index ball_events_fielder2_id_idx on public.ball_events (fielder2_id);

-- ── RLS + grants ────────────────────────────────────────────────────────────
alter table public.matches enable row level security;
alter table public.innings enable row level security;
alter table public.match_players enable row level security;
alter table public.ball_events enable row level security;

create policy matches_select on public.matches for select to anon, authenticated using (true);
create policy innings_select on public.innings for select to anon, authenticated using (true);
create policy match_players_select on public.match_players for select to authenticated using (true);
create policy ball_events_select on public.ball_events for select to anon, authenticated using (true);

grant select on public.matches, public.innings, public.ball_events to authenticated;
-- anon: every column except scorer-written free text (commentary, substitute fielder names, penalty reason,
-- innings end reason). Free text is frozen at write time and can carry junior names, bypassing the junior display
-- rule; anon-facing pages render from structured fields (batting_scorecard.dismissal_text is built that way).
-- Pinned by the anon free-text denylist meta-test (001_meta).
grant select on public.matches to anon;
grant select (id, match_id, innings_number, batting_side, status, target, bonus_runs, is_dls, total_overs_override,
              created_at, updated_at) on public.innings to anon;
grant select (id, innings_id, match_id, sequence_number, over_number, ball_in_over, batter_id, non_striker_id,
              bowler_id, runs_off_bat, extras_type, extras_runs, noball_runs_type, is_boundary_four,
              is_boundary_six, is_non_delivery, dismissal_type, dismissed_player_id, fielder_id, fielder2_id,
              penalty_to_fielding, wagon_x, wagon_y, pitch_length, pitch_line, shot_type, bowling_type,
              execution_quality, decision_quality, created_at) on public.ball_events to anon;
-- match_players exposes player_id; anon reads it only through public.public_match_players (junior display rule).
grant select on public.match_players to authenticated;
grant select, insert, update, delete on public.matches, public.innings, public.match_players, public.ball_events to service_role;

-- Fixture metadata only: status, toss and result columns are written by scoring RPCs.
grant insert (season_id, competition_id, opponent_id, ground_id, match_date, our_team_side, match_format,
  scoring_mode, overs_per_innings, xi_size, last_man_stands, max_overs_per_bowler, free_hit_on_no_ball, id)
  on public.matches to authenticated;
grant update (season_id, competition_id, opponent_id, ground_id, match_date, our_team_side, match_format,
  scoring_mode, overs_per_innings, xi_size, last_man_stands, max_overs_per_bowler, free_hit_on_no_ball)
  on public.matches to authenticated;
grant delete on public.matches to authenticated;

create policy matches_insert on public.matches for insert to authenticated
  with check (status = 'upcoming' and (select private.has_capability('coach')) and (select private.club_writable()));
create policy matches_update on public.matches for update to authenticated
  using (status = 'upcoming' and (select private.has_capability('coach')) and (select private.club_writable()))
  with check (status = 'upcoming' and (select private.has_capability('coach')) and (select private.club_writable()));
create policy matches_delete on public.matches for delete to authenticated
  using (status = 'upcoming' and (select private.has_capability('admin')) and (select private.club_writable()));

-- ── public_match_players: anon-safe view (same pattern as public_players) ──────────────────────
-- Club players are named per the club's junior_display rule; hidden juniors become 'Junior player' with a
-- null player_id; opposition players pass their display_name through.
create function private.public_match_players_rows()
returns table (
  id uuid, match_id uuid, side public.team_side, player_id uuid, display_name text, batting_order int,
  actual_batting_position int, is_captain boolean, is_keeper boolean, is_substitute boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with s as (select junior_display from public.club_settings limit 1)
  select mp.id, mp.match_id, mp.side,
         case when p.is_junior and (select junior_display from s) = 'hidden' then null else mp.player_id end,
         case when mp.player_id is null then mp.display_name
              when p.is_junior and (select junior_display from s) = 'hidden' then 'Junior player'
              when p.is_junior and (select junior_display from s) = 'first_name_initial'
                then p.first_name || ' ' || left(p.last_name, 1) || '.'
              else p.first_name || ' ' || p.last_name end,
         mp.batting_order, mp.actual_batting_position, mp.is_captain, mp.is_keeper, mp.is_substitute
    from public.match_players mp
    left join public.players p on p.id = mp.player_id;
$$;

create view public.public_match_players with (security_invoker = true) as
  select id, match_id, side, player_id, display_name, batting_order, actual_batting_position,
         is_captain, is_keeper, is_substitute
    from private.public_match_players_rows();

grant execute on function private.public_match_players_rows() to anon, authenticated, service_role;
grant select on public.public_match_players to anon, authenticated, service_role;
