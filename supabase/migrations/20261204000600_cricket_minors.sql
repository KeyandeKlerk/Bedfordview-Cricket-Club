-- Deferred minors (database side), part 2: cricket and scoring.

-- ══ matches.created_by is not public ══════════════════════════════════════════════════════════════
-- anon read every matches column, including the creating staff member's user id. Grant every column except
-- created_by (computed from the live column list so later columns are not forgotten). lib/db/cricket.ts selects an
-- explicit column list (MATCH_COLUMNS) instead of '*'.
revoke select on public.matches from anon;
do $$
declare
  cols text;
begin
  select string_agg(quote_ident(a.attname), ', ' order by a.attnum) into cols
    from pg_attribute a
   where a.attrelid = 'public.matches'::regclass and a.attnum > 0 and not a.attisdropped
     and a.attname <> 'created_by';
  execute format('grant select (%s) on public.matches to anon', cols);
end;
$$;

-- ══ Ball player references belong to the ball's match ═════════════════════════════════════════════
-- record_ball checks sides; this covers every other write path (correct_ball, service role, direct updates): all
-- referenced match_players must be in the ball's own match.
create function private.ball_players_in_match()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1 from unnest(array[new.batter_id, new.non_striker_id, new.bowler_id, new.dismissed_player_id,
                               new.fielder_id, new.fielder2_id]) r(id)
     where r.id is not null
       and not exists (select 1 from public.match_players mp where mp.id = r.id and mp.match_id = new.match_id)) then
    perform private.invalid_ball('player_not_in_match', 'Every player on a ball must belong to the ball''s match.');
  end if;
  return new;
end;
$$;
create trigger ball_events_players_in_match
  before insert or update of match_id, batter_id, non_striker_id, bowler_id, dismissed_player_id, fielder_id, fielder2_id
  on public.ball_events
  for each row execute function private.ball_players_in_match();

-- ══ Extra consistency checks ══════════════════════════════════════════════════════════════════════
-- A wide or no-ball always costs at least the 1-run penalty; byes and leg-byes are never off the bat.
alter table public.ball_events
  add constraint ball_wide_noball_min_extras
    check (extras_type is null or extras_type not in ('wide', 'no_ball') or extras_runs >= 1) not valid,
  add constraint ball_bye_legbye_no_bat_runs
    check (extras_type is null or extras_type not in ('bye', 'leg_bye') or runs_off_bat = 0) not valid;
alter table public.ball_events validate constraint ball_wide_noball_min_extras;
alter table public.ball_events validate constraint ball_bye_legbye_no_bat_runs;

-- ══ Scoring lock release while suspended ══════════════════════════════════════════════════════════
-- Releasing is housekeeping, not a scoring write: a scorer may let go of the lock while the club is suspended.
create or replace function private.release_scoring_lock_impl(match_id uuid, session_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.begin_rpc('release_scoring_lock');
  perform private.assert_scorer_capability();
  -- Idempotent: releasing a lock you do not hold changes nothing.
  delete from private.scoring_sessions s
   where s.match_id = release_scoring_lock_impl.match_id
     and s.holder_user_id = (select auth.uid())
     and s.session_id = release_scoring_lock_impl.session_id;
end;
$$;

-- ══ list_scorers: distinguishable labels ══════════════════════════════════════════════════════════
-- Scorers without a player profile were all "Scorer". The handover list (staff only) now labels them with the
-- local part of their login email. (scorer_display_name, which feeds the PUBLIC match_scoring_status, is unchanged.)
create or replace function private.list_scorers_impl()
returns table (user_id uuid, display_name text)
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.begin_rpc('list_scorers');
  if (select auth.uid()) is null then
    perform private.raise_error('NOT_AUTHENTICATED', 'Sign in required.');
  end if;
  if not ((select private.has_capability('scorer')) or (select private.has_capability('coach'))
          or (select private.has_capability('admin'))) then
    perform private.raise_error('FORBIDDEN', 'Only scorers, coaches and admins can list scorers.');
  end if;
  return query
    select u.uid,
           coalesce((select pp.display_name from public.players p
                       join private.public_players_rows() pp on pp.id = p.id
                      where p.user_id = u.uid),
                    'Scorer (' || coalesce(nullif(split_part((select a.email::text from auth.users a where a.id = u.uid), '@', 1), ''),
                                           left(u.uid::text, 8)) || ')')
      from (select distinct ur.user_id as uid from public.user_roles ur where ur.role in ('scorer', 'admin')) u
     order by 2, 1;
end;
$$;

-- ══ write_xi: case-variant duplicate player ids and raw unique violations ═════════════════════════
-- A player_id repeated with different letter case passed the duplicate check and hit the unique index (23505).
create or replace function private.write_xi(match_id uuid, side public.team_side, xi jsonb, xi_size int, ours boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  entries jsonb;
  short boolean := false;
  n int;
  e jsonb;
  label text := side::text || '_xi';
begin
  if jsonb_typeof(xi) = 'array' then
    entries := xi;
  elsif jsonb_typeof(xi) = 'object' and jsonb_typeof(xi -> 'players') = 'array'
        and coalesce(jsonb_typeof(xi -> 'short_side'), 'boolean') in ('boolean', 'null') then
    entries := xi -> 'players';
    short := coalesce((xi ->> 'short_side')::boolean, false);
  else
    perform private.raise_error('INVALID_INPUT', label || ' must be {"short_side": bool, "players": [...]} or an array.');
  end if;

  n := jsonb_array_length(entries);
  if n > write_xi.xi_size or (n < write_xi.xi_size and not (short and n >= 2)) then
    perform private.raise_error('INVALID_INPUT', format(
      '%s has %s players; this match needs %s (fewer, minimum 2, only with "short_side": true).',
      label, n, write_xi.xi_size));
  end if;

  for e in select value from jsonb_array_elements(entries) loop
    if jsonb_typeof(e) <> 'object'
       or coalesce(jsonb_typeof(e -> 'is_captain'), 'boolean') <> 'boolean'
       or coalesce(jsonb_typeof(e -> 'is_keeper'), 'boolean') <> 'boolean'
       or coalesce(jsonb_typeof(e -> 'batting_order'), 'number') <> 'number'
       or coalesce(jsonb_typeof(e -> 'player_id'), 'string') <> 'string'
       or coalesce(jsonb_typeof(e -> 'name'), 'string') <> 'string' then
      perform private.raise_error('INVALID_INPUT', label || ' contains a malformed entry.');
    end if;
    if (e ->> 'batting_order') is not null
       and not ((e ->> 'batting_order') ~ '^[0-9]{1,2}$' and (e ->> 'batting_order')::int between 1 and 99) then
      perform private.raise_error('INVALID_INPUT', label || ': batting_order must be a positive whole number.');
    end if;
    if ours then
      if (e ->> 'name') is not null or (e ->> 'player_id') is null
         or (e ->> 'player_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
        perform private.raise_error('INVALID_INPUT', label || ': club players are given by player_id only.');
      end if;
      if not exists (select 1 from public.players p
                      where p.id = (e ->> 'player_id')::uuid and p.is_active and p.archived_at is null) then
        perform private.raise_error('INVALID_INPUT', label || ': unknown, inactive or archived player.');
      end if;
    else
      if (e ->> 'player_id') is not null or length(btrim(coalesce(e ->> 'name', ''))) not between 1 and 100 then
        perform private.raise_error('INVALID_INPUT', label || ': opposition players are given by name (1-100 characters) only.');
      end if;
    end if;
  end loop;

  if (select count(*) from jsonb_array_elements(entries) x where (x.value ->> 'is_captain')::boolean) <> 1 then
    perform private.raise_error('INVALID_INPUT', label || ' must have exactly one captain.');
  end if;
  if (select count(*) from jsonb_array_elements(entries) x where (x.value ->> 'is_keeper')::boolean) <> 1 then
    perform private.raise_error('INVALID_INPUT', label || ' must have exactly one wicket-keeper.');
  end if;
  if ours and (select count(distinct lower(x.value ->> 'player_id')) from jsonb_array_elements(entries) x) <> n then
    perform private.raise_error('INVALID_INPUT', label || ' lists a player more than once.');
  end if;
  if (select count(x.value ->> 'batting_order') <> count(distinct (x.value ->> 'batting_order')::int)
        from jsonb_array_elements(entries) x) then
    perform private.raise_error('INVALID_INPUT', label || ' repeats a batting_order.');
  end if;

  begin
    insert into public.match_players (match_id, side, player_id, display_name, batting_order, is_captain, is_keeper)
    select write_xi.match_id, write_xi.side,
           case when ours then (x.value ->> 'player_id')::uuid end,
           case when not ours then btrim(x.value ->> 'name') end,
           (x.value ->> 'batting_order')::int,
           coalesce((x.value ->> 'is_captain')::boolean, false),
           coalesce((x.value ->> 'is_keeper')::boolean, false)
      from jsonb_array_elements(entries) x;
  exception when unique_violation then
    perform private.raise_error('INVALID_INPUT', label || ' lists a player more than once, or a player is already in this match.');
  end;
end;
$$;

-- ══ start_innings: the fourth innings is batted by the side that did not bat third ═════════════════
create or replace function private.start_innings_impl(
  match_id uuid, innings_no int, striker_id uuid, non_striker_id uuid, bowler_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.matches;
  prev public.innings;
  pend public.innings;
  bat_side public.team_side;
  striker_side public.team_side;
  non_striker_side public.team_side;
  bowler_side public.team_side;
  first_side public.team_side;
  result uuid;
begin
  perform private.begin_rpc('start_innings');
  perform private.assert_scorer();
  m := private.lock_match(start_innings_impl.match_id);
  perform private.assert_lock_holder(m.id);
  if m.status not in ('in_progress', 'innings_break') then
    perform private.raise_error('INVALID_TRANSITION', 'The match is not in progress.');
  end if;

  select mp.side into striker_side from public.match_players mp
   where mp.id = start_innings_impl.striker_id and mp.match_id = m.id;
  select mp.side into non_striker_side from public.match_players mp
   where mp.id = start_innings_impl.non_striker_id and mp.match_id = m.id;
  select mp.side into bowler_side from public.match_players mp
   where mp.id = start_innings_impl.bowler_id and mp.match_id = m.id;
  if striker_side is null or non_striker_side is null or bowler_side is null then
    perform private.raise_error('INVALID_INPUT', 'Striker, non-striker and bowler must be players in this match.');
  end if;
  if start_innings_impl.striker_id = start_innings_impl.non_striker_id
     or striker_side <> non_striker_side or bowler_side = striker_side then
    perform private.raise_error('INVALID_INPUT',
      'Striker and non-striker must be two different batters from one side; the bowler from the other.');
  end if;
  bat_side := striker_side;

  -- Re-calling for the live innings before its first ball replaces the openers. Looked up by number so a
  -- pending later innings (created ahead by award_penalty_runs) does not hide it.
  select * into prev from public.innings i
   where i.match_id = m.id and i.innings_number = start_innings_impl.innings_no and i.status = 'in_progress'
   for update;
  if found then
    if exists (select 1 from public.ball_events b where b.innings_id = prev.id) then
      perform private.raise_error('INVALID_INPUT', 'This innings is already under way.');
    end if;
    if bat_side <> prev.batting_side then
      perform private.raise_error('INVALID_INPUT', 'The openers must come from the batting side.');
    end if;
    update public.innings i
       set opening_striker_id = start_innings_impl.striker_id,
           opening_non_striker_id = start_innings_impl.non_striker_id,
           opening_bowler_id = start_innings_impl.bowler_id
     where i.id = prev.id;
    return prev.id;
  end if;

  select * into prev from public.innings i where i.match_id = m.id
   order by i.innings_number desc limit 1 for update;

  -- end_innings / declare_innings leave the next innings 'pending' (holding its target): start that row.
  if found and prev.status = 'pending' then
    pend := prev;
    select * into prev from public.innings i
     where i.match_id = m.id and i.innings_number = pend.innings_number - 1 for update;
  end if;

  -- 2 innings per match, 4 in a test: nothing follows the last one (complete_match ends the match).
  if coalesce(prev.innings_number, 0) >= private.max_innings(m.match_format)
     or start_innings_impl.innings_no > private.max_innings(m.match_format) then
    perform private.raise_error('INVALID_TRANSITION', format('A %s match has at most %s innings.',
      m.match_format, private.max_innings(m.match_format)));
  end if;
  if start_innings_impl.innings_no is distinct from coalesce(prev.innings_number, 0) + 1 then
    perform private.raise_error('INVALID_INPUT', format('The next innings is number %s.', coalesce(prev.innings_number, 0) + 1));
  end if;
  if prev.id is not null and prev.status not in ('completed', 'declared') then
    perform private.raise_error('INVALID_TRANSITION', 'The previous innings has not finished.');
  end if;
  if prev.id is null then
    -- First innings: the toss decides who bats.
    first_side := case when m.toss_decision = 'bat' then m.toss_won_by
                       when m.toss_won_by = 'home' then 'away'::public.team_side
                       else 'home'::public.team_side end;
    if bat_side <> first_side then
      perform private.raise_error('INVALID_INPUT', 'The toss decides which side bats first.');
    end if;
  elsif start_innings_impl.innings_no = 2 and bat_side = prev.batting_side then
    perform private.raise_error('INVALID_INPUT', 'The second innings is batted by the other side.');
  elsif start_innings_impl.innings_no = 4 and bat_side = prev.batting_side then
    perform private.raise_error('INVALID_INPUT', 'The fourth innings is batted by the side that did not bat third.');
  end if;

  if pend.id is not null then
    update public.innings i
       set batting_side = bat_side, status = 'in_progress',
           opening_striker_id = start_innings_impl.striker_id,
           opening_non_striker_id = start_innings_impl.non_striker_id,
           opening_bowler_id = start_innings_impl.bowler_id
     where i.id = pend.id
    returning i.id into result;
  else
    insert into public.innings (match_id, innings_number, batting_side, status,
                                opening_striker_id, opening_non_striker_id, opening_bowler_id)
    values (m.id, start_innings_impl.innings_no, bat_side, 'in_progress',
            start_innings_impl.striker_id, start_innings_impl.non_striker_id, start_innings_impl.bowler_id)
    returning id into result;
  end if;
  if m.status = 'innings_break' then
    update public.matches x set status = 'in_progress' where x.id = m.id;
  end if;
  return result;
end;
$$;

-- ══ record_ball: a duplicate (innings, sequence) is SEQUENCE_CONFLICT ═══════════════════════════════
create or replace function private.record_ball_impl(ball jsonb, expected_sequence int, session_id uuid)
returns public.ball_events
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.ball_events;
  existing public.ball_events;
  inn public.innings;
  m public.matches;
  st jsonb;
  mid uuid;
  cname text;
begin
  perform private.begin_rpc('record_ball');
  perform private.assert_scorer_capability();

  if jsonb_typeof(record_ball_impl.ball) is distinct from 'object' then
    perform private.raise_error('INVALID_INPUT', 'ball must be a JSON object.');
  end if;
  begin
    r := jsonb_populate_record(null::public.ball_events, record_ball_impl.ball);
  exception when data_exception then
    perform private.raise_error('INVALID_INPUT', 'ball contains a malformed value: ' || sqlerrm);
  end;
  if r.id is null or r.innings_id is null then
    perform private.raise_error('INVALID_INPUT', 'ball.id (client-generated uuid) and ball.innings_id are required.');
  end if;

  -- Idempotent replay: the stored row, unchanged, with no billing, feature, lock or sequence checks.
  select * into existing from public.ball_events b where b.id = r.id;
  if found then
    if existing.innings_id <> r.innings_id then
      perform private.raise_error('INVALID_INPUT', 'This ball id is already used in another innings.');
    end if;
    return existing;
  end if;
  -- An undone ball is never re-inserted by a replay.
  if exists (select 1 from private.undone_balls u where u.id = r.id) then
    perform private.invalid_ball('UNDONE', 'This ball was undone and cannot be recorded again; send a new ball id.');
  end if;

  -- A new ball is a write: club writable, and Tier-2 annotations need professional_scoring.
  if r.wagon_x is not null or r.wagon_y is not null or r.pitch_length is not null or r.pitch_line is not null
     or r.shot_type is not null or r.bowling_type is not null or r.execution_quality is not null
     or r.decision_quality is not null then
    perform private.assert_writable('professional_scoring');
  else
    perform private.assert_writable();
  end if;

  select i.match_id into mid from public.innings i where i.id = r.innings_id;
  if mid is null then
    perform private.raise_error('NOT_FOUND', 'Innings not found.');
  end if;
  if record_ball_impl.session_id is null then
    perform private.raise_error('INVALID_INPUT', 'session_id is required.');
  end if;
  m := private.lock_match(mid);
  -- A finished (or abandoned) match: say so before the lock check, so a stale device stops retrying.
  if m.status <> 'in_progress' then
    perform private.raise_error('INNINGS_NOT_IN_PROGRESS', 'This match is not in progress.');
  end if;
  perform private.assert_lock_holder(m.id, record_ball_impl.session_id);
  select * into inn from public.innings i where i.id = r.innings_id and i.match_id = m.id for update;
  if not found then
    -- Removed by amend_match_setup while this call waited for the match row.
    perform private.raise_error('NOT_FOUND', 'The innings no longer exists; the match setup was amended.');
  end if;
  -- A concurrent replay of the same id may have committed while this call waited, or an undo of it.
  select * into existing from public.ball_events b where b.id = r.id;
  if found then
    if existing.innings_id <> r.innings_id then
      perform private.raise_error('INVALID_INPUT', 'This ball id is already used in another innings.');
    end if;
    return existing;
  end if;
  if exists (select 1 from private.undone_balls u where u.id = r.id) then
    perform private.invalid_ball('UNDONE', 'This ball was undone and cannot be recorded again; send a new ball id.');
  end if;
  if inn.status <> 'in_progress' then
    perform private.raise_error('INNINGS_NOT_IN_PROGRESS', 'This innings is not in progress.');
  end if;

  st := private.innings_state(inn.id);
  if record_ball_impl.expected_sequence is distinct from (st ->> 'next_sequence')::int then
    perform private.raise_error('SEQUENCE_CONFLICT', format('Expected sequence %s; current max is %s.',
      coalesce(record_ball_impl.expected_sequence::text, 'null'), (st ->> 'next_sequence')::int - 1));
  end if;

  -- Server-owned columns; client values are ignored.
  r.match_id := m.id;
  r.sequence_number := (st ->> 'next_sequence')::int;
  r.over_number := (st ->> 'over_number')::int;
  r.ball_in_over := (st ->> 'ball_in_over')::int;  -- a non-delivery shares the slot of the next delivery
  r.created_at := now();
  r.runs_off_bat := coalesce(r.runs_off_bat, 0);
  r.extras_runs := coalesce(r.extras_runs, 0);
  r.is_boundary_four := coalesce(r.is_boundary_four, false);
  r.is_boundary_six := coalesce(r.is_boundary_six, false);
  r.is_non_delivery := coalesce(r.is_non_delivery, false);
  r.penalty_to_fielding := coalesce(r.penalty_to_fielding, false);

  perform private.validate_ball(r, inn, m, st);

  begin
    insert into public.ball_events select r.*;
  exception
    when check_violation or not_null_violation or foreign_key_violation then
      get stacked diagnostics cname = constraint_name;
      perform private.invalid_ball('constraint', coalesce(cname, sqlerrm) || ' violated.');
    when unique_violation then
      get stacked diagnostics cname = constraint_name;
      if cname = 'ball_events_innings_id_sequence_number_key' then
        perform private.raise_error('SEQUENCE_CONFLICT', 'That sequence number was taken by another ball; reload and retry.');
      end if;
      perform private.raise_error('INVALID_INPUT', 'This ball id is already used.');
  end;
  return r;
end;
$$;
