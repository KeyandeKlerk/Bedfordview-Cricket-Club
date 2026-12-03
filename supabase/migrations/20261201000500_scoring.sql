-- Scoring (first half): server-enforced scoring lock, handover, atomic match setup, innings start.
-- Replaces the old lock (DEFINER function with caller-supplied user id, anon-executable, publicly readable,
-- never enforced on writes). Here: the lock row is private, bound to auth.uid(), and every scoring write
-- checks it server-side.

-- ── Lock state (not exposed) ──────────────────────────────────────────────────
create table private.scoring_sessions (
  match_id uuid primary key references public.matches(id) on delete cascade,
  holder_user_id uuid not null references auth.users(id) on delete cascade,
  session_id uuid not null,
  heartbeat_at timestamptz not null default now(),
  acquired_at timestamptz not null default now(),
  handover_to uuid references auth.users(id) on delete set null,
  handover_requested_at timestamptz,
  check ((handover_to is null) = (handover_requested_at is null))
);
create index scoring_sessions_holder_user_id_idx on private.scoring_sessions (holder_user_id);
create index scoring_sessions_handover_to_idx on private.scoring_sessions (handover_to);
create index scoring_sessions_heartbeat_at_idx on private.scoring_sessions (heartbeat_at);
-- Deleting the user a handover was requested for sets handover_to NULL (FK action); handover_requested_at must
-- follow or the pairing CHECK fails and the user delete is rejected. ON DELETE SET NULL (column list) may only
-- name FK columns, so a BEFORE UPDATE trigger (fired by the FK action) clears the timestamp instead.
create function private.scoring_sessions_clear_handover()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.handover_to is null then
    new.handover_requested_at := null;
  end if;
  return new;
end;
$$;
create trigger scoring_sessions_clear_handover before update of handover_to on private.scoring_sessions
  for each row execute function private.scoring_sessions_clear_handover();
alter table private.scoring_sessions enable row level security;
-- No grants to anon/authenticated: only the SECURITY DEFINER functions below touch it.
comment on table private.scoring_sessions is
  'One scoring lock per match. Held while heartbeat_at is within 2 minutes; reaped after 10 minutes.';

-- Openers recorded by start_innings (balls carry the live striker/bowler afterwards).
alter table public.innings
  add column opening_striker_id uuid references public.match_players(id) on delete restrict,
  add column opening_non_striker_id uuid references public.match_players(id) on delete restrict,
  add column opening_bowler_id uuid references public.match_players(id) on delete restrict;
create index innings_opening_striker_id_idx on public.innings (opening_striker_id);
create index innings_opening_non_striker_id_idx on public.innings (opening_non_striker_id);
create index innings_opening_bowler_id_idx on public.innings (opening_bowler_id);

-- ── Internal helpers (no grants: only called from DEFINER functions owned by postgres) ──
-- Public-facing scorer name: the holder's linked player through the junior display rule, else 'Scorer'.
create function private.scorer_display_name(user_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select pp.display_name
       from public.players p
       join private.public_players_rows() pp on pp.id = p.id
      where p.user_id = scorer_display_name.user_id),
    'Scorer');
$$;

-- Caller must be signed in with the scorer capability (admin implies it; coach does not). Identity only:
-- record_ball uses it alone before its read-only replay path, then checks billing itself.
create function private.assert_scorer_capability()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    perform private.raise_error('NOT_AUTHENTICATED', 'Sign in required.');
  end if;
  if not private.has_capability('scorer') then
    perform private.raise_error('FORBIDDEN', 'Scoring requires the scorer capability.');
  end if;
end;
$$;

-- Scorer capability and club writable (every scoring write).
create function private.assert_scorer()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.assert_scorer_capability();
  perform private.assert_writable();
end;
$$;

-- Caller holds an unexpired lock on the match (and, when given, with this session).
-- FOR SHARE keeps the session row locked until the caller's transaction ends, so a takeover or handover
-- (which update that row) waits for an in-flight write instead of letting a stale holder write after it;
-- if the row changed first, the re-checked WHERE fails and the caller gets NOT_LOCK_HOLDER.
-- Lock order everywhere: matches row (private.lock_match) first, then the scoring_sessions row.
-- renew/release touch only the session row and never wait on the match row, so no cycle exists.
create function private.assert_lock_holder(match_id uuid, session_id uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from private.scoring_sessions s
   where s.match_id = assert_lock_holder.match_id
     and s.holder_user_id = (select auth.uid())
     and (assert_lock_holder.session_id is null or s.session_id = assert_lock_holder.session_id)
     and s.heartbeat_at >= now() - interval '2 minutes'
     for share;
  if not found then
    perform private.raise_error('NOT_LOCK_HOLDER', 'You do not hold the scoring lock for this match.');
  end if;
end;
$$;

-- Lock the match row for the rest of the transaction; NOT_FOUND if missing.
create function private.lock_match(match_id uuid)
returns public.matches
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.matches;
begin
  select * into m from public.matches x where x.id = lock_match.match_id for update;
  if not found then
    perform private.raise_error('NOT_FOUND', 'Match not found.');
  end if;
  return m;
end;
$$;

-- ── Public status view (who is scoring; no ids, no session tokens) ─────────────
create function private.match_scoring_status_rows()
returns table (match_id uuid, scorer_display_name text, since timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select s.match_id, private.scorer_display_name(s.holder_user_id), s.acquired_at
    from private.scoring_sessions s
   where s.heartbeat_at >= now() - interval '2 minutes';
$$;

create view public.match_scoring_status with (security_invoker = true) as
  select match_id, scorer_display_name, since from private.match_scoring_status_rows();

grant execute on function private.match_scoring_status_rows() to anon, authenticated, service_role;
grant select on public.match_scoring_status to anon, authenticated, service_role;

-- ── Lock RPCs ─────────────────────────────────────────────────────────────────
create function private.acquire_scoring_lock_impl(match_id uuid, session_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid;
  hb timestamptz;
  holder uuid;
begin
  perform private.begin_rpc('acquire_scoring_lock');
  perform private.assert_scorer();
  uid := (select auth.uid());
  if acquire_scoring_lock_impl.session_id is null then
    perform private.raise_error('INVALID_INPUT', 'session_id is required.');
  end if;
  -- Match row first (lock order), so a takeover waits for an in-flight setup write.
  perform private.lock_match(acquire_scoring_lock_impl.match_id);
  -- Single statement: a concurrent acquirer blocks on the conflicting row and then re-evaluates the WHERE
  -- against the committed winner, so at most one of two racing acquirers gets a row back.
  insert into private.scoring_sessions as s (match_id, holder_user_id, session_id, heartbeat_at, acquired_at)
  values (acquire_scoring_lock_impl.match_id, uid, acquire_scoring_lock_impl.session_id, now(), now())
  on conflict on constraint scoring_sessions_pkey do update set
    holder_user_id = excluded.holder_user_id,
    session_id = excluded.session_id,
    heartbeat_at = excluded.heartbeat_at,
    acquired_at = case when s.holder_user_id = excluded.holder_user_id and s.session_id = excluded.session_id
                       then s.acquired_at else excluded.acquired_at end,
    handover_to = case when s.holder_user_id = excluded.holder_user_id and s.session_id = excluded.session_id
                       then s.handover_to end,
    handover_requested_at = case when s.holder_user_id = excluded.holder_user_id and s.session_id = excluded.session_id
                                 then s.handover_requested_at end
  where s.heartbeat_at < now() - interval '2 minutes'
     or (s.holder_user_id = excluded.holder_user_id and s.session_id = excluded.session_id)
  returning s.heartbeat_at into hb;
  if hb is null then
    select s.holder_user_id into holder from private.scoring_sessions s
     where s.match_id = acquire_scoring_lock_impl.match_id;
    perform private.raise_error('LOCK_HELD',
      'Scoring is in progress by ' || private.scorer_display_name(holder) || '.');
  end if;
  return jsonb_build_object('held', true, 'expires_at', hb + interval '2 minutes');
end;
$$;

create function private.renew_scoring_lock_impl(match_id uuid, session_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  hb timestamptz;
begin
  perform private.begin_rpc('renew_scoring_lock');
  perform private.assert_scorer();
  -- Same holder and session only; an expired lock nobody has taken over may still be renewed.
  update private.scoring_sessions s set heartbeat_at = now()
   where s.match_id = renew_scoring_lock_impl.match_id
     and s.holder_user_id = (select auth.uid())
     and s.session_id = renew_scoring_lock_impl.session_id
  returning s.heartbeat_at into hb;
  if hb is null then
    perform private.raise_error('NOT_LOCK_HOLDER', 'The scoring lock was lost; acquire it again.');
  end if;
  return jsonb_build_object('held', true, 'expires_at', hb + interval '2 minutes');
end;
$$;

create function private.release_scoring_lock_impl(match_id uuid, session_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.begin_rpc('release_scoring_lock');
  perform private.assert_scorer();
  -- Idempotent: releasing a lock you do not hold changes nothing.
  delete from private.scoring_sessions s
   where s.match_id = release_scoring_lock_impl.match_id
     and s.holder_user_id = (select auth.uid())
     and s.session_id = release_scoring_lock_impl.session_id;
end;
$$;

create function private.request_handover_impl(match_id uuid, to_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.begin_rpc('request_handover');
  perform private.assert_scorer();
  perform private.lock_match(request_handover_impl.match_id);
  perform private.assert_lock_holder(request_handover_impl.match_id);
  -- The target's own capability is re-checked (with its MFA state) when it accepts.
  if request_handover_impl.to_user_id is null
     or request_handover_impl.to_user_id = (select auth.uid())
     or not exists (select 1 from public.user_roles ur
                     where ur.user_id = request_handover_impl.to_user_id and ur.role in ('scorer', 'admin')) then
    perform private.raise_error('INVALID_INPUT', 'Handover target must be another user with the scorer capability.');
  end if;
  update private.scoring_sessions s
     set handover_to = request_handover_impl.to_user_id, handover_requested_at = now()
   where s.match_id = request_handover_impl.match_id;
end;
$$;

create function private.accept_handover_impl(match_id uuid, session_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  s private.scoring_sessions;
begin
  perform private.begin_rpc('accept_handover');
  perform private.assert_scorer();
  if accept_handover_impl.session_id is null then
    perform private.raise_error('INVALID_INPUT', 'session_id is required.');
  end if;
  perform private.lock_match(accept_handover_impl.match_id);
  select * into s from private.scoring_sessions x where x.match_id = accept_handover_impl.match_id for update;
  if not found or s.handover_to is null then
    perform private.raise_error('INVALID_TRANSITION', 'No handover is pending for this match.');
  end if;
  if s.handover_to <> (select auth.uid()) then
    perform private.raise_error('FORBIDDEN', 'This handover was offered to another scorer.');
  end if;
  if s.handover_requested_at < now() - interval '5 minutes' then
    perform private.raise_error('INVALID_TRANSITION', 'The handover request has expired.');
  end if;
  update private.scoring_sessions x
     set holder_user_id = (select auth.uid()), session_id = accept_handover_impl.session_id,
         heartbeat_at = now(), acquired_at = now(), handover_to = null, handover_requested_at = null
   where x.match_id = accept_handover_impl.match_id;
  return jsonb_build_object('held', true, 'expires_at', now() + interval '2 minutes');
end;
$$;

-- ── Match setup ───────────────────────────────────────────────────────────────
-- Validates one side's payload and inserts its match_players. Payload: {"short_side": bool, "players": [...]}
-- or a bare array (= not short). Entries: {player_id | name, is_captain, is_keeper, batting_order}.
create function private.write_xi(match_id uuid, side public.team_side, xi jsonb, xi_size int, ours boolean)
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
  if ours and (select count(distinct x.value ->> 'player_id') from jsonb_array_elements(entries) x) <> n then
    perform private.raise_error('INVALID_INPUT', label || ' lists a player more than once.');
  end if;
  if (select count(x.value ->> 'batting_order') <> count(distinct (x.value ->> 'batting_order')::int)
        from jsonb_array_elements(entries) x) then
    perform private.raise_error('INVALID_INPUT', label || ' repeats a batting_order.');
  end if;

  insert into public.match_players (match_id, side, player_id, display_name, batting_order, is_captain, is_keeper)
  select write_xi.match_id, write_xi.side,
         case when ours then (x.value ->> 'player_id')::uuid end,
         case when not ours then btrim(x.value ->> 'name') end,
         (x.value ->> 'batting_order')::int,
         coalesce((x.value ->> 'is_captain')::boolean, false),
         coalesce((x.value ->> 'is_keeper')::boolean, false)
    from jsonb_array_elements(entries) x;
end;
$$;

create function private.start_match_impl(
  match_id uuid, home_xi jsonb, away_xi jsonb, toss_winner public.team_side, toss_decision public.toss_decision)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.matches;
begin
  perform private.begin_rpc('start_match');
  perform private.assert_scorer();
  m := private.lock_match(start_match_impl.match_id);
  if m.scoring_mode = 'professional' then
    perform private.assert_writable('professional_scoring');
  end if;
  perform private.assert_lock_holder(m.id);
  if m.status <> 'upcoming' then
    perform private.raise_error('INVALID_TRANSITION', 'Only an upcoming match can be started.');
  end if;
  if start_match_impl.toss_winner is null or start_match_impl.toss_decision is null then
    perform private.raise_error('INVALID_INPUT', 'Toss winner and decision are required.');
  end if;
  perform private.write_xi(m.id, 'home', start_match_impl.home_xi, m.xi_size, m.our_team_side = 'home');
  perform private.write_xi(m.id, 'away', start_match_impl.away_xi, m.xi_size, m.our_team_side = 'away');
  update public.matches x
     set toss_won_by = start_match_impl.toss_winner, toss_decision = start_match_impl.toss_decision,
         status = 'in_progress'
   where x.id = m.id;
end;
$$;

create function private.amend_match_setup_impl(match_id uuid, home_xi jsonb, away_xi jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.matches;
begin
  perform private.begin_rpc('amend_match_setup');
  perform private.assert_scorer();
  m := private.lock_match(amend_match_setup_impl.match_id);
  perform private.assert_lock_holder(m.id);
  -- Lock the innings rows before looking for balls: record_ball locks its innings row FOR UPDATE, so a ball
  -- being recorded concurrently either commits first (and is seen below) or waits until this amend ends.
  perform 1 from public.innings i where i.match_id = m.id for update;
  if exists (select 1 from public.ball_events b where b.match_id = m.id) then
    perform private.raise_error('MATCH_STARTED', 'The first ball has been bowled; the setup can no longer be amended.');
  end if;
  if m.status not in ('in_progress', 'innings_break') then
    perform private.raise_error('INVALID_TRANSITION', 'Only a started match can be amended (use start_match).');
  end if;
  -- No balls exist, so any started innings only holds openers: clear it; the scorer picks openers again.
  delete from public.innings i where i.match_id = m.id;
  delete from public.match_players mp where mp.match_id = m.id;
  perform private.write_xi(m.id, 'home', amend_match_setup_impl.home_xi, m.xi_size, m.our_team_side = 'home');
  perform private.write_xi(m.id, 'away', amend_match_setup_impl.away_xi, m.xi_size, m.our_team_side = 'away');
  update public.matches x set status = 'in_progress' where x.id = m.id;
end;
$$;

create function private.start_innings_impl(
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

  select * into prev from public.innings i where i.match_id = m.id
   order by i.innings_number desc limit 1 for update;

  -- Re-calling for the current innings before its first ball replaces the openers.
  if found and prev.innings_number = start_innings_impl.innings_no and prev.status = 'in_progress' then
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

-- ── Public wrappers (SECURITY INVOKER) ────────────────────────────────────────
create function public.acquire_scoring_lock(match_id uuid, session_id uuid)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.acquire_scoring_lock_impl(match_id, session_id); $$;
create function public.renew_scoring_lock(match_id uuid, session_id uuid)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.renew_scoring_lock_impl(match_id, session_id); $$;
create function public.release_scoring_lock(match_id uuid, session_id uuid)
returns void language sql security invoker set search_path = ''
as $$ select private.release_scoring_lock_impl(match_id, session_id); $$;
create function public.request_handover(match_id uuid, to_user_id uuid)
returns void language sql security invoker set search_path = ''
as $$ select private.request_handover_impl(match_id, to_user_id); $$;
create function public.accept_handover(match_id uuid, session_id uuid)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.accept_handover_impl(match_id, session_id); $$;
create function public.start_match(
  match_id uuid, home_xi jsonb, away_xi jsonb, toss_winner public.team_side, toss_decision public.toss_decision)
returns void language sql security invoker set search_path = ''
as $$ select private.start_match_impl(match_id, home_xi, away_xi, toss_winner, toss_decision); $$;
create function public.amend_match_setup(match_id uuid, home_xi jsonb, away_xi jsonb)
returns void language sql security invoker set search_path = ''
as $$ select private.amend_match_setup_impl(match_id, home_xi, away_xi); $$;
create function public.start_innings(
  match_id uuid, innings_no int, striker_id uuid, non_striker_id uuid, bowler_id uuid)
returns uuid language sql security invoker set search_path = ''
as $$ select private.start_innings_impl(match_id, innings_no, striker_id, non_striker_id, bowler_id); $$;

comment on function public.acquire_scoring_lock(uuid, uuid) is
  'Scorer only. Takes the match''s scoring lock for (caller, session_id), or renews it if already held by that '
  'pair. Returns {"held": true, "expires_at"}. Raises LOCK_HELD (DETAIL names the scorer) while another '
  'session holds an unexpired lock (TTL 2 minutes from the last heartbeat).';
comment on function public.renew_scoring_lock(uuid, uuid) is
  'Heartbeat (send every ~30s). Raises NOT_LOCK_HOLDER once another session has taken the lock.';
comment on function public.release_scoring_lock(uuid, uuid) is
  'Releases the caller''s lock for this session; a no-op if not held.';
comment on function public.request_handover(uuid, uuid) is
  'Lock holder offers the lock to another user with the scorer capability; the offer lasts 5 minutes.';
comment on function public.accept_handover(uuid, uuid) is
  'The offered user takes the lock with their own session_id within 5 minutes of the request.';
comment on function public.start_match(uuid, jsonb, jsonb, public.team_side, public.toss_decision) is
  'Lock holder only. Atomically writes both XIs, the toss and status in_progress for an upcoming match. '
  'home_xi / away_xi: {"short_side": bool, "players": [entry, ...]} or a bare array of entries (= short_side '
  'false). Entry: {"player_id": uuid} for the club''s side (matches.our_team_side; active, unarchived players) '
  'or {"name": text} for the opposition, plus "is_captain" bool, "is_keeper" bool, "batting_order" int. '
  'Each side needs exactly matches.xi_size players (fewer, minimum 2, only with "short_side": true), exactly '
  'one captain and one keeper. Professional scoring_mode needs the professional_scoring feature.';
comment on function public.amend_match_setup(uuid, jsonb, jsonb) is
  'Lock holder only. Replaces both XIs (same payload rules as start_match) before the first ball; raises '
  'MATCH_STARTED after it. Any started innings (openers only) is removed; call start_innings again.';
comment on function public.start_innings(uuid, int, uuid, uuid, uuid) is
  'Lock holder only. Starts innings innings_no (next in sequence, previous completed/declared) with '
  'match_players ids: striker and non-striker from the batting side, bowler from the other side. Innings 1 '
  'must follow the toss; innings 2 is batted by the other side. Repeating the call for the current innings '
  'before its first ball replaces the openers. INVALID_TRANSITION beyond the format''s last innings (2, or 4 in a '
  'test). A pending innings left by end_innings / declare_innings '
  '(holding the chase target) is started in place. Returns the innings id.';

grant execute on function
  private.acquire_scoring_lock_impl(uuid, uuid),
  private.renew_scoring_lock_impl(uuid, uuid),
  private.release_scoring_lock_impl(uuid, uuid),
  private.request_handover_impl(uuid, uuid),
  private.accept_handover_impl(uuid, uuid),
  private.start_match_impl(uuid, jsonb, jsonb, public.team_side, public.toss_decision),
  private.amend_match_setup_impl(uuid, jsonb, jsonb),
  private.start_innings_impl(uuid, int, uuid, uuid, uuid),
  public.acquire_scoring_lock(uuid, uuid),
  public.renew_scoring_lock(uuid, uuid),
  public.release_scoring_lock(uuid, uuid),
  public.request_handover(uuid, uuid),
  public.accept_handover(uuid, uuid),
  public.start_match(uuid, jsonb, jsonb, public.team_side, public.toss_decision),
  public.amend_match_setup(uuid, jsonb, jsonb),
  public.start_innings(uuid, int, uuid, uuid, uuid)
  to authenticated;

-- ── Reaper cron ───────────────────────────────────────────────────────────────
create function private.reap_scoring_sessions()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from private.scoring_sessions where heartbeat_at < now() - interval '10 minutes';
$$;

select cron.schedule('scoring-session-reaper', '*/5 * * * *',
  $$select set_config('app.source', 'cron:scoring_session_reaper', true); select private.reap_scoring_sessions();$$);

-- ── Recording balls ───────────────────────────────────────────────────────────
-- Pure read helper (no locks; callers lock first): the state of an innings as the next ball sees it.
-- Over membership is recomputed from sequence order and private.is_legal_delivery (not read from the stored
-- over_number), so it stays right after corrections. Keys:
--   innings_id, next_sequence (max sequence_number + 1), legal_balls, team_wickets (private.is_team_wicket),
--   over_number (0-indexed over the next ball belongs to = legal_balls / 6),
--   ball_in_over (deliveries already in that over, wides/no-balls included, non-deliveries excluded),
--   last_bowler_id (bowler of the latest delivery), previous_over_bowler_ids / current_over_bowler_ids
--   (everyone who delivered in over_number - 1 / over_number), bowler_overs ({match_player_id: overs
--   bowled, part overs counted}), free_hit (matches.free_hit_on_no_ball and the latest non-wide delivery
--   was a no-ball: it persists through wides and no-balls until a legal delivery), out_player_ids
--   (dismissed by a team wicket; retired hurt batters are not out). Null when the innings does not exist.
-- Penalties and retirements (is_non_delivery) never count as deliveries anywhere here.
-- innings_state_at(innings_id, before_sequence) is the same state as the ball with that sequence_number saw it
-- (only earlier balls); correct_ball uses it to re-validate an innings ball by ball. Null = all balls.
create function private.innings_state_at(innings_id uuid, before_sequence int)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with i as (
    select x.id, m.free_hit_on_no_ball
      from public.innings x join public.matches m on m.id = x.match_id
     where x.id = innings_state_at.innings_id
  ), b as (
    select e.sequence_number, e.bowler_id, e.extras_type, e.is_non_delivery, e.dismissal_type, e.dismissed_player_id,
           private.is_legal_delivery(e.extras_type, e.is_non_delivery) as legal,
           coalesce(count(*) filter (where private.is_legal_delivery(e.extras_type, e.is_non_delivery))
             over (order by e.sequence_number rows between unbounded preceding and 1 preceding), 0)::int / 6 as ov
      from public.ball_events e
     where e.innings_id = innings_state_at.innings_id
       and (innings_state_at.before_sequence is null or e.sequence_number < innings_state_at.before_sequence)
  ), lb as (
    select count(*) filter (where b.legal)::int as n from b
  )
  select jsonb_build_object(
    'innings_id', i.id,
    'next_sequence', coalesce((select max(b.sequence_number) from b), 0) + 1,
    'legal_balls', lb.n,
    'team_wickets', (select count(*) from b where private.is_team_wicket(b.dismissal_type))::int,
    'over_number', lb.n / 6,
    'ball_in_over', (select count(*) from b where b.ov = lb.n / 6 and not b.is_non_delivery)::int,
    'last_bowler_id', (select b.bowler_id from b where not b.is_non_delivery order by b.sequence_number desc limit 1),
    'previous_over_bowler_ids', coalesce((select jsonb_agg(distinct b.bowler_id) from b
                                           where b.ov = lb.n / 6 - 1 and not b.is_non_delivery), '[]'::jsonb),
    'current_over_bowler_ids', coalesce((select jsonb_agg(distinct b.bowler_id) from b
                                          where b.ov = lb.n / 6 and not b.is_non_delivery), '[]'::jsonb),
    'bowler_overs', coalesce((select jsonb_object_agg(q.bowler_id, q.n)
                                from (select b.bowler_id, count(distinct b.ov)::int as n from b
                                       where not b.is_non_delivery group by b.bowler_id) q), '{}'::jsonb),
    'free_hit', i.free_hit_on_no_ball and coalesce((select b.extras_type = 'no_ball' from b
                                                     where not b.is_non_delivery and b.extras_type is distinct from 'wide'
                                                     order by b.sequence_number desc limit 1), false),
    'out_player_ids', coalesce((select jsonb_agg(b.dismissed_player_id order by b.sequence_number) from b
                                 where private.is_team_wicket(b.dismissal_type)), '[]'::jsonb))
  from i, lb;
$$;

create function private.innings_state(innings_id uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select private.innings_state_at(innings_state.innings_id, null);
$$;
-- No grants: called only from SECURITY DEFINER functions owned by postgres.

create function private.invalid_ball(reason text, detail text)
returns void
language plpgsql
set search_path = ''
as $$
begin
  perform private.raise_error('INVALID_BALL', reason || ': ' || detail);
end;
$$;

-- Ids removed by undo_last_ball. record_ball refuses them (INVALID_BALL / UNDONE) so an offline replay of an
-- undone ball cannot resurrect it (Review Focus 2).
create table private.undone_balls (
  id uuid primary key,
  innings_id uuid not null references public.innings(id) on delete cascade,
  undone_at timestamptz not null default now()
);
create index undone_balls_innings_id_idx on private.undone_balls (innings_id);
alter table private.undone_balls enable row level security;
-- No grants: only the SECURITY DEFINER scoring functions touch it.

-- The ball rules, shared by record_ball (one new ball) and correct_ball (every ball of the innings, each
-- against the state before it). r carries server-owned columns already defaulted; st is
-- private.innings_state_at(innings, r.sequence_number) (= innings_state for a new ball). Raises INVALID_BALL.
create function private.validate_ball(r public.ball_events, inn public.innings, m public.matches, st jsonb)
returns void
language plpgsql
set search_path = ''
as $$
declare
  bat_side public.team_side := inn.batting_side;
  side_size int;
  wickets int;
  all_out boolean;
  is_penalty boolean;
  outs uuid[];
  either_end constant public.dismissal_type[] := array['run_out', 'obstructing_field', 'retired_hurt', 'retired_out', 'timed_out']::public.dismissal_type[];
  no_ball_outs constant public.dismissal_type[] := array['run_out', 'obstructing_field', 'handled_ball']::public.dismissal_type[];
  retirements constant public.dismissal_type[] := array['retired_hurt', 'retired_out', 'timed_out']::public.dismissal_type[];
begin
  -- Innings complete. Penalty events are exempt: MCC Law 41 penalty runs may be awarded after the final
  -- ball or wicket. Retirements are not exempt.
  select count(*) into side_size from public.match_players mp
   where mp.match_id = m.id and mp.side = bat_side and not mp.is_substitute;
  wickets := (st ->> 'team_wickets')::int;
  all_out := wickets >= side_size - (case when m.last_man_stands then 0 else 1 end);
  is_penalty := r.is_non_delivery and r.extras_type is not distinct from 'penalty';
  if not is_penalty then
    if (st ->> 'legal_balls')::int >= 6 * coalesce(inn.total_overs_override, m.overs_per_innings) then
      perform private.invalid_ball('overs_complete', 'All overs in this innings have been bowled.');
    end if;
    if all_out then
      perform private.invalid_ball('all_out', 'The batting side is all out.');
    end if;
  end if;

  -- Non-deliveries: a penalty, or a retirement / timed out, with no runs.
  if r.is_non_delivery then
    if not ((r.extras_type = 'penalty' and r.dismissal_type is null and r.runs_off_bat = 0)
         or (r.extras_type is null and r.dismissal_type = any (retirements) and r.runs_off_bat = 0 and r.extras_runs = 0)) then
      perform private.invalid_ball('non_delivery_mismatch',
        'A non-delivery is a penalty (extras_type penalty) or a retirement / timed out, with no runs off the bat.');
    end if;
  elsif r.extras_type = 'penalty' or r.dismissal_type = any (retirements) then
    perform private.invalid_ball('non_delivery_mismatch', 'Penalties, retirements and timed out are non-deliveries.');
  end if;

  -- Who is on the field.
  if r.batter_id is null or r.non_striker_id is null
     or (select count(*) from public.match_players mp
          where mp.id in (r.batter_id, r.non_striker_id) and mp.match_id = m.id and mp.side = bat_side) <> 2 then
    if r.batter_id is not distinct from r.non_striker_id and r.batter_id is not null then
      perform private.invalid_ball('batters_not_distinct', 'Striker and non-striker must be different players.');
    end if;
    perform private.invalid_ball('batter_not_batting_side', 'Striker and non-striker must be batting-side players in this match.');
  end if;
  if r.bowler_id is null or not exists (select 1 from public.match_players mp
      where mp.id = r.bowler_id and mp.match_id = m.id and mp.side <> bat_side) then
    perform private.invalid_ball('bowler_not_fielding_side', 'The bowler must be a fielding-side player in this match.');
  end if;
  if exists (select 1 from unnest(array[r.fielder_id, r.fielder2_id]) f(id)
              where f.id is not null and not exists (select 1 from public.match_players mp
                where mp.id = f.id and mp.match_id = m.id and mp.side <> bat_side)) then
    perform private.invalid_ball('fielder_not_fielding_side', 'Fielders must be fielding-side players in this match.');
  end if;
  outs := array(select jsonb_array_elements_text(st -> 'out_player_ids')::uuid);
  -- Once only one batter is left (last man stands, or a penalty after all out), the non-striker column
  -- names the departed partner.
  if r.batter_id = any (outs)
     or (r.non_striker_id = any (outs)
         and not ((m.last_man_stands and wickets = side_size - 1) or (is_penalty and all_out))) then
    perform private.invalid_ball('batter_already_out', 'A dismissed batter cannot be at the crease.');
  end if;
  -- A placeholder non-striker (above) is already out and cannot be dismissed again.
  if r.dismissed_player_id = any (outs) then
    perform private.invalid_ball('batter_already_out', 'This player is already out.');
  end if;

  -- Dismissals.
  if r.dismissal_type is not null and r.dismissed_player_id is not null then
    if not (r.dismissed_player_id = r.batter_id
            or (r.dismissal_type = any (either_end) and r.dismissed_player_id = r.non_striker_id)) then
      perform private.invalid_ball('dismissed_not_at_crease', format(
        'For %s the dismissed player must be the striker%s.', r.dismissal_type,
        case when r.dismissal_type = any (either_end) then ' or non-striker' else '' end));
    end if;
    if r.extras_type = 'wide' and r.dismissal_type <> all
       (array['run_out', 'stumped', 'hit_wicket', 'obstructing_field', 'handled_ball']::public.dismissal_type[]) then
      perform private.invalid_ball('wide_dismissal', format('%s is not possible off a wide.', r.dismissal_type));
    end if;
    if r.extras_type = 'no_ball' and r.dismissal_type <> all (no_ball_outs) then
      perform private.invalid_ball('no_ball_dismissal', format('%s is not possible off a no-ball.', r.dismissal_type));
    end if;
    if r.extras_type in ('bye', 'leg_bye')
       and r.dismissal_type = any (array['caught', 'bowled', 'lbw', 'hit_wicket']::public.dismissal_type[]) then
      perform private.invalid_ball('bye_dismissal', format('%s is not possible off a %s.', r.dismissal_type, r.extras_type));
    end if;
    if not r.is_non_delivery and (st ->> 'free_hit')::boolean and r.dismissal_type <> all (no_ball_outs) then
      perform private.invalid_ball('free_hit_dismissal', format('%s is not possible on a free hit.', r.dismissal_type));
    end if;
  end if;

  -- Bowling restrictions (deliveries only).
  if not r.is_non_delivery then
    if (st -> 'previous_over_bowler_ids') ? r.bowler_id::text then
      perform private.invalid_ball('bowler_consecutive_overs', 'A bowler may not bowl two consecutive overs, or part of them.');
    end if;
    if m.max_overs_per_bowler is not null and not ((st -> 'current_over_bowler_ids') ? r.bowler_id::text)
       and coalesce((st -> 'bowler_overs' ->> r.bowler_id::text)::int, 0) >= m.max_overs_per_bowler then
      perform private.invalid_ball('bowler_over_limit', format('This bowler has bowled the maximum of %s overs.', m.max_overs_per_bowler));
    end if;
  end if;
end;
$$;
-- No grants: called only from SECURITY DEFINER functions owned by postgres.

-- The only write path for ball_events. Order: scorer capability → idempotent replay (a read-only no-op with
-- no further checks, so an offline replay succeeds even after the lock moved on, the club was suspended or
-- an entitlement changed) / undone id (INVALID_BALL UNDONE: never re-inserted) → billing + Tier-2 feature
-- (assert_writable) → match row (match in progress) → session row FOR SHARE → innings row FOR UPDATE (lock
-- order shared with amend_match_setup, start_innings and the Task 10 RPCs) → in-progress →
-- expected_sequence → private.validate_ball → insert. The innings FOR UPDATE serialises concurrent callers
-- on one innings, so of two calls with the same expected_sequence exactly one succeeds.
create function private.record_ball_impl(ball jsonb, expected_sequence int, session_id uuid)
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
      perform private.raise_error('INVALID_INPUT', 'This ball id is already used.');
  end;
  return r;
end;
$$;

create function public.record_ball(ball jsonb, expected_sequence int, session_id uuid)
returns public.ball_events language sql security invoker set search_path = ''
as $$ select private.record_ball_impl(ball, expected_sequence, session_id); $$;

comment on function public.record_ball(jsonb, int, uuid) is
  'Lock holder only (scorer capability, session_id from acquire_scoring_lock). The only way to write a ball. '
  'ball: a ball_events row as JSON with a client-generated "id" and "innings_id"; sequence_number, '
  'over_number, ball_in_over and match_id are computed by the server (client values ignored). '
  'Idempotent: an id already recorded in this innings returns the stored row unchanged (no lock or sequence '
  'checks), in another innings raises INVALID_INPUT; an id removed by undo_last_ball raises INVALID_BALL '
  '(reason UNDONE) and is never re-inserted. A match not in progress raises INNINGS_NOT_IN_PROGRESS before '
  'the lock check. expected_sequence must be the current max + 1, else '
  'SEQUENCE_CONFLICT (DETAIL has the current max). Other errors: NOT_LOCK_HOLDER, NOT_FOUND, '
  'INNINGS_NOT_IN_PROGRESS, FEATURE_DISABLED (Tier-2 columns without professional_scoring), INVALID_BALL '
  '(DETAIL "<reason>: text"; reasons overs_complete, all_out, non_delivery_mismatch, batter_not_batting_side, '
  'batters_not_distinct, bowler_not_fielding_side, fielder_not_fielding_side, batter_already_out, '
  'dismissed_not_at_crease, wide_dismissal, no_ball_dismissal, bye_dismissal, free_hit_dismissal, '
  'bowler_consecutive_overs, bowler_over_limit, constraint; penalties are exempt from overs_complete and '
  'all_out). A replay also succeeds while the club is suspended. Penalties and retirements are '
  'is_non_delivery events: they never count as balls and share ball_in_over with the next delivery.';

grant execute on function
  private.record_ball_impl(jsonb, int, uuid),
  public.record_ball(jsonb, int, uuid)
  to authenticated;

-- ── Undo, corrections, innings end, match completion (Task 10) ───────────────
-- Lock order everywhere: matches row (private.lock_match) → scoring_sessions row FOR SHARE
-- (private.assert_lock_holder) → innings row(s) FOR UPDATE. Never innings before match.

-- Runs of an innings: bat runs + extras of every event (wides, no-balls, byes, penalty events awarded to the
-- batting side) + innings.bonus_runs. Penalty events awarded to the fielding side (penalty_to_fielding) are
-- not this innings' runs. Reused by the stats views.
create function private.innings_runs(innings_id uuid)
returns int
language sql
stable
set search_path = ''
as $$
  select (coalesce((select sum(e.runs_off_bat + e.extras_runs) from public.ball_events e
                     where e.innings_id = innings_runs.innings_id
                       and not (e.extras_type is not distinct from 'penalty' and e.penalty_to_fielding)), 0)
          + coalesce((select i.bonus_runs from public.innings i where i.id = innings_runs.innings_id), 0))::int;
$$;

-- Innings per match: 4 for a test (two each), 2 for every limited-overs format.
create function private.max_innings(match_format public.match_format)
returns int
language sql
immutable
set search_path = ''
as $$
  select case when max_innings.match_format = 'test' then 4 else 2 end;
$$;

-- Chase target of a 2-innings match: innings 1 runs + 1 on innings 2 (left alone once set by DLS).
-- 4-innings formats get no target. Callers hold the innings rows.
create function private.set_next_target(innings_id uuid)
returns void
language sql
set search_path = ''
as $$
  update public.innings n
     set target = private.innings_runs(i.id) + 1
    from public.innings i
    join public.matches m on m.id = i.match_id
   where i.id = set_next_target.innings_id
     and i.innings_number = 1 and i.status in ('completed', 'declared')
     and private.max_innings(m.match_format) = 2
     and n.match_id = i.match_id and n.innings_number = 2 and not n.is_dls
     and n.target is distinct from private.innings_runs(i.id) + 1;
$$;

-- Structured result of a finished match from its completed/declared innings (no writes). Keys: result_type,
-- winning_side, margin_runs, margin_wickets, result_text. no_result when fewer than 2 innings had a legal
-- ball. Only innings up to private.max_innings count (defensive; start_innings refuses more). The side batting last chases: ahead → wins by wickets (side size - 1 - wickets lost; - 0 with last
-- man stands), behind → the other side wins by runs, level → tie. A DLS chase compares against target - 1.
-- Four-innings matches are drawn unless the fourth innings finishes the match or the side batting third is
-- all out still behind (an innings win).
create function private.match_result(match_id uuid)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  m public.matches;
  last public.innings;
  played int;
  chase public.team_side;
  chase_runs int;
  other_runs int;
  side_size int;
  wkts int;
  spare int;
  all_out boolean;
  four boolean;
  winner public.team_side;
  mr int;
  mw int;
  rtype public.match_result_type;
  txt text;
  innings_win boolean := false;
begin
  select * into m from public.matches x where x.id = match_result.match_id;
  select count(*) into played from public.innings i
   where i.match_id = m.id and i.status in ('completed', 'declared')
     and i.innings_number <= private.max_innings(m.match_format)
     and exists (select 1 from public.ball_events b
                  where b.innings_id = i.id and private.is_legal_delivery(b.extras_type, b.is_non_delivery));
  if played < 2 then
    return jsonb_build_object('result_type', 'no_result', 'winning_side', null, 'margin_runs', null,
                              'margin_wickets', null, 'result_text', 'No result');
  end if;

  select * into last from public.innings i
   where i.match_id = m.id and i.status in ('completed', 'declared')
     and i.innings_number <= private.max_innings(m.match_format)
     and exists (select 1 from public.ball_events b
                  where b.innings_id = i.id and private.is_legal_delivery(b.extras_type, b.is_non_delivery))
   order by i.innings_number desc limit 1;
  chase := last.batting_side;
  select coalesce(sum(private.innings_runs(i.id)), 0) into chase_runs from public.innings i
   where i.match_id = m.id and i.batting_side = chase and i.status in ('completed', 'declared')
     and i.innings_number <= private.max_innings(m.match_format);
  select coalesce(sum(private.innings_runs(i.id)), 0) into other_runs from public.innings i
   where i.match_id = m.id and i.batting_side <> chase and i.status in ('completed', 'declared')
     and i.innings_number <= private.max_innings(m.match_format);
  four := private.max_innings(m.match_format) = 4;
  if not four and last.is_dls and last.target is not null then
    other_runs := last.target - 1;
  end if;
  select count(*) into side_size from public.match_players mp
   where mp.match_id = m.id and mp.side = chase and not mp.is_substitute;
  select count(*) into wkts from public.ball_events b
   where b.innings_id = last.id and private.is_team_wicket(b.dismissal_type);
  spare := side_size - (case when m.last_man_stands then 0 else 1 end);
  all_out := last.status = 'completed' and wkts >= spare;

  if not four or last.innings_number = 4 then
    if chase_runs > other_runs then
      winner := chase;
      mw := greatest(spare - wkts, 0);
    elsif four and not all_out then
      rtype := 'draw';
    elsif chase_runs < other_runs then
      winner := case chase when 'home' then 'away'::public.team_side else 'home'::public.team_side end;
      mr := other_runs - chase_runs;
    else
      rtype := 'tie';
    end if;
  elsif last.innings_number = 3 and all_out and chase_runs < other_runs then
    winner := case chase when 'home' then 'away'::public.team_side else 'home'::public.team_side end;
    mr := other_runs - chase_runs;
    innings_win := true;
  else
    rtype := 'draw';
  end if;

  if winner is not null then
    rtype := case when winner = m.our_team_side then 'win'::public.match_result_type else 'loss'::public.match_result_type end;
    txt := case when winner = m.our_team_side
                then (select s.short_name from public.club_settings s)
                else (select o.canonical_name from public.opponents o where o.id = m.opponent_id) end
           || ' won by '
           || case when mw is not null then mw || ' wicket' || case when mw = 1 then '' else 's' end
                   else case when innings_win then 'an innings and ' else '' end
                        || mr || ' run' || case when mr = 1 then '' else 's' end end
           || case when not four and last.is_dls then ' (DLS method)' else '' end;
  else
    txt := case rtype when 'tie' then 'Match tied' else 'Match drawn' end;
  end if;
  return jsonb_build_object('result_type', rtype, 'winning_side', winner, 'margin_runs', mr,
                            'margin_wickets', mw, 'result_text', txt);
end;
$$;

-- Writes private.match_result onto the match row and returns it. Caller holds the match row.
create function private.apply_match_result(match_id uuid)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  res jsonb := private.match_result(apply_match_result.match_id);
begin
  update public.matches x
     set result_type = (res ->> 'result_type')::public.match_result_type,
         winning_side = (res ->> 'winning_side')::public.team_side,
         margin_runs = (res ->> 'margin_runs')::int,
         margin_wickets = (res ->> 'margin_wickets')::int,
         result_text = res ->> 'result_text'
   where x.id = apply_match_result.match_id;
  return res;
end;
$$;

-- Recomputes over_number / ball_in_over of every ball of an innings from sequence order (the same rule
-- record_ball uses for a new ball). Caller holds the innings row.
create function private.renumber_innings(innings_id uuid)
returns void
language sql
set search_path = ''
as $$
  update public.ball_events x
     set over_number = q.ov, ball_in_over = q.bio
    from (
      select o.id, o.ov,
             coalesce(count(*) filter (where not o.is_non_delivery)
               over (partition by o.ov order by o.sequence_number rows between unbounded preceding and 1 preceding), 0)::int as bio
        from (select e.id, e.sequence_number, e.is_non_delivery,
                     coalesce(count(*) filter (where private.is_legal_delivery(e.extras_type, e.is_non_delivery))
                       over (order by e.sequence_number rows between unbounded preceding and 1 preceding), 0)::int / 6 as ov
                from public.ball_events e
               where e.innings_id = renumber_innings.innings_id) o
    ) q
   where x.id = q.id and (x.over_number, x.ball_in_over) is distinct from (q.ov, q.bio);
$$;

-- Task 11 replaces this (marks selected-but-absent players did_not_play).
create function private.on_match_completed(match_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  select where false and match_id is not null;
$$;
-- No grants on the helpers above: called only from SECURITY DEFINER functions owned by postgres.

create function private.undo_last_ball_impl(innings_id uuid, session_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  mid uuid;
  m public.matches;
  inn public.innings;
  bid uuid;
begin
  perform private.begin_rpc('undo_last_ball');
  perform private.assert_scorer();
  select i.match_id into mid from public.innings i where i.id = undo_last_ball_impl.innings_id;
  if mid is null then
    perform private.raise_error('NOT_FOUND', 'Innings not found.');
  end if;
  if undo_last_ball_impl.session_id is null then
    perform private.raise_error('INVALID_INPUT', 'session_id is required.');
  end if;
  m := private.lock_match(mid);
  if m.status <> 'in_progress' then
    perform private.raise_error('INNINGS_NOT_IN_PROGRESS', 'This match is not in progress.');
  end if;
  perform private.assert_lock_holder(m.id, undo_last_ball_impl.session_id);
  select * into inn from public.innings i where i.id = undo_last_ball_impl.innings_id and i.match_id = m.id for update;
  if not found then
    perform private.raise_error('NOT_FOUND', 'Innings not found.');
  end if;
  if inn.status <> 'in_progress' then
    -- Re-opening a finished innings is not supported in P1.
    perform private.raise_error('INNINGS_NOT_IN_PROGRESS', 'This innings is not in progress.');
  end if;
  delete from public.ball_events b
   where b.innings_id = inn.id
     and b.sequence_number = (select max(x.sequence_number) from public.ball_events x where x.innings_id = inn.id)
  returning b.id into bid;
  if bid is null then
    perform private.raise_error('INVALID_TRANSITION', 'There is no ball to undo in this innings.');
  end if;
  insert into private.undone_balls (id, innings_id) values (bid, inn.id);
  return bid;
end;
$$;

create function private.correct_ball_impl(ball_id uuid, patch jsonb, session_id uuid)
returns public.ball_events
language plpgsql
security definer
set search_path = ''
as $$
declare
  allowed constant text[] := array['runs_off_bat', 'extras_type', 'extras_runs', 'noball_runs_type',
    'is_boundary_four', 'is_boundary_six', 'dismissal_type', 'dismissed_player_id', 'fielder_id',
    'fielder_substitute_name', 'fielder2_id', 'fielder2_substitute_name', 'batter_id', 'non_striker_id',
    'bowler_id', 'commentary',
    'wagon_x', 'wagon_y', 'pitch_length', 'pitch_line', 'shot_type', 'bowling_type', 'execution_quality',
    'decision_quality'];
  tier2 constant text[] := array['wagon_x', 'wagon_y', 'pitch_length', 'pitch_line', 'shot_type', 'bowling_type',
    'execution_quality', 'decision_quality'];
  bad text;
  old public.ball_events;
  r public.ball_events;
  b public.ball_events;
  m public.matches;
  inn public.innings;
  cname text;
begin
  perform private.begin_rpc('correct_ball');
  perform private.assert_scorer_capability();
  if jsonb_typeof(correct_ball_impl.patch) is distinct from 'object' or correct_ball_impl.patch = '{}'::jsonb then
    perform private.raise_error('INVALID_INPUT', 'patch must be a non-empty JSON object.');
  end if;
  select string_agg(k, ', ' order by k) into bad from jsonb_object_keys(correct_ball_impl.patch) k where k <> all (allowed);
  if bad is not null then
    perform private.raise_error('INVALID_INPUT', 'Only these fields may be corrected: '
      || array_to_string(allowed, ', ') || ' (not ' || bad || ').');
  end if;
  if exists (select 1 from jsonb_each(correct_ball_impl.patch) e where e.key = any (tier2) and e.value <> 'null'::jsonb) then
    perform private.assert_writable('professional_scoring');
  else
    perform private.assert_writable();
  end if;

  select * into old from public.ball_events x where x.id = correct_ball_impl.ball_id;
  if not found then
    perform private.raise_error('NOT_FOUND', 'Ball not found.');
  end if;
  m := private.lock_match(old.match_id);
  if m.status in ('completed', 'abandoned') then
    -- After the match: admin only, no lock, flagged in the audit trail by its own source.
    if not private.has_capability('admin') then
      perform private.raise_error('FORBIDDEN', 'Only an admin can correct a ball once the match has finished.');
    end if;
    perform private.begin_rpc('correct_ball_post_completion');
  else
    if correct_ball_impl.session_id is null then
      perform private.raise_error('INVALID_INPUT', 'session_id is required.');
    end if;
    perform private.assert_lock_holder(m.id, correct_ball_impl.session_id);
  end if;
  select * into inn from public.innings i where i.id = old.innings_id for update;
  -- Re-read under the innings lock: an undo may have removed the ball while this call waited.
  select * into old from public.ball_events x where x.id = correct_ball_impl.ball_id;
  if not found then
    perform private.raise_error('NOT_FOUND', 'Ball not found.');
  end if;

  begin
    r := jsonb_populate_record(old, correct_ball_impl.patch);
  exception when data_exception then
    perform private.raise_error('INVALID_INPUT', 'patch contains a malformed value: ' || sqlerrm);
  end;

  begin
    update public.ball_events x
       set runs_off_bat = r.runs_off_bat, extras_type = r.extras_type, extras_runs = r.extras_runs,
           noball_runs_type = r.noball_runs_type, is_boundary_four = r.is_boundary_four,
           is_boundary_six = r.is_boundary_six, dismissal_type = r.dismissal_type,
           dismissed_player_id = r.dismissed_player_id, fielder_id = r.fielder_id,
           fielder_substitute_name = r.fielder_substitute_name, fielder2_id = r.fielder2_id,
           fielder2_substitute_name = r.fielder2_substitute_name, batter_id = r.batter_id,
           non_striker_id = r.non_striker_id, bowler_id = r.bowler_id, commentary = r.commentary,
           wagon_x = r.wagon_x, wagon_y = r.wagon_y, pitch_length = r.pitch_length, pitch_line = r.pitch_line,
           shot_type = r.shot_type, bowling_type = r.bowling_type, execution_quality = r.execution_quality,
           decision_quality = r.decision_quality
     where x.id = old.id;
  exception
    when check_violation or not_null_violation or foreign_key_violation then
      get stacked diagnostics cname = constraint_name;
      perform private.invalid_ball('constraint', coalesce(cname, sqlerrm) || ' violated.');
  end;

  -- Over numbers follow from sequence order; then every ball is re-validated against the state before it.
  -- Any violation raises, rolling back the whole correction.
  perform private.renumber_innings(inn.id);
  for b in select * from public.ball_events e where e.innings_id = inn.id order by e.sequence_number loop
    perform private.validate_ball(b, inn, m, private.innings_state_at(inn.id, b.sequence_number));
  end loop;

  perform private.set_next_target(inn.id);
  if m.status = 'completed' then
    perform private.apply_match_result(m.id);
  end if;
  select * into r from public.ball_events x where x.id = old.id;
  return r;
end;
$$;

-- Shared by end_innings / declare_innings: closes the live innings; if another innings follows, creates it
-- as 'pending' (2-innings formats: with the chase target) and puts the match in innings_break.
create function private.close_innings(innings_id uuid, new_status public.innings_status, reason text, session_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  mid uuid;
  m public.matches;
  inn public.innings;
begin
  perform private.assert_scorer();
  select i.match_id into mid from public.innings i where i.id = close_innings.innings_id;
  if mid is null then
    perform private.raise_error('NOT_FOUND', 'Innings not found.');
  end if;
  if close_innings.session_id is null then
    perform private.raise_error('INVALID_INPUT', 'session_id is required.');
  end if;
  m := private.lock_match(mid);
  perform private.assert_lock_holder(m.id, close_innings.session_id);
  select * into inn from public.innings i where i.id = close_innings.innings_id and i.match_id = m.id for update;
  if not found then
    perform private.raise_error('NOT_FOUND', 'Innings not found.');
  end if;
  if inn.status <> 'in_progress' or m.status <> 'in_progress' then
    perform private.raise_error('INNINGS_NOT_IN_PROGRESS', 'This innings is not in progress.');
  end if;
  update public.innings i set status = close_innings.new_status, end_reason = close_innings.reason
   where i.id = inn.id;
  if inn.innings_number < private.max_innings(m.match_format) then
    -- The next side is provisional (a test's third innings may be a follow-on): start_innings sets it.
    insert into public.innings (match_id, innings_number, batting_side, status)
    values (m.id, inn.innings_number + 1,
            case inn.batting_side when 'home' then 'away'::public.team_side else 'home'::public.team_side end,
            'pending');
    perform private.set_next_target(inn.id);
    update public.matches x set status = 'innings_break' where x.id = m.id;
  end if;
end;
$$;

create function private.end_innings_impl(innings_id uuid, reason text, session_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  why text := btrim(coalesce(end_innings_impl.reason, ''));
begin
  perform private.begin_rpc('end_innings');
  perform private.assert_scorer();
  if length(why) not between 1 and 200 then
    perform private.raise_error('INVALID_INPUT', 'A reason (1-200 characters) is required to end an innings.');
  end if;
  perform private.close_innings(end_innings_impl.innings_id, 'completed', why, end_innings_impl.session_id);
end;
$$;

create function private.declare_innings_impl(innings_id uuid, session_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.begin_rpc('declare_innings');
  perform private.assert_scorer();
  perform private.close_innings(declare_innings_impl.innings_id, 'declared', 'Declared', declare_innings_impl.session_id);
end;
$$;

create function private.complete_match_impl(match_id uuid, session_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.matches;
  res jsonb;
  uid uuid;
begin
  perform private.begin_rpc('complete_match');
  perform private.assert_scorer();
  if complete_match_impl.session_id is null then
    perform private.raise_error('INVALID_INPUT', 'session_id is required.');
  end if;
  m := private.lock_match(complete_match_impl.match_id);
  perform private.assert_lock_holder(m.id, complete_match_impl.session_id);
  if m.status not in ('in_progress', 'innings_break') then
    perform private.raise_error('INVALID_TRANSITION', 'Only a match in progress can be completed.');
  end if;
  perform 1 from public.innings i where i.match_id = m.id for update;
  if exists (select 1 from public.innings i where i.match_id = m.id and i.status = 'in_progress') then
    perform private.raise_error('INVALID_TRANSITION', 'End or declare the current innings first.');
  end if;
  -- An innings that never started (pending, no balls) was not played.
  delete from public.innings i
   where i.match_id = m.id and i.status = 'pending'
     and not exists (select 1 from public.ball_events b where b.innings_id = i.id);

  update public.matches x set status = 'completed' where x.id = m.id;
  res := private.apply_match_result(m.id);
  delete from private.scoring_sessions s where s.match_id = m.id;
  perform private.on_match_completed(m.id);
  for uid in
    select distinct p.user_id from public.match_players mp join public.players p on p.id = mp.player_id
     where mp.match_id = m.id and p.user_id is not null
  loop
    perform private.notify(uid, 'match_completed', 'Match result', res ->> 'result_text',
      jsonb_build_object('match_id', m.id), 'match_completed:' || m.id || ':' || uid);
  end loop;
  return res;
end;
$$;

create function private.abandon_match_impl(match_id uuid, reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  why text := btrim(coalesce(abandon_match_impl.reason, ''));
  m public.matches;
begin
  perform private.begin_rpc('abandon_match');
  if (select auth.uid()) is null then
    perform private.raise_error('NOT_AUTHENTICATED', 'Sign in required.');
  end if;
  if not (private.has_capability('scorer') or private.has_capability('coach') or private.has_capability('admin')) then
    perform private.raise_error('FORBIDDEN', 'Abandoning a match requires the scorer, coach or admin capability.');
  end if;
  perform private.assert_writable();
  if length(why) not between 1 and 200 then
    perform private.raise_error('INVALID_INPUT', 'A reason (1-200 characters) is required to abandon a match.');
  end if;
  m := private.lock_match(abandon_match_impl.match_id);
  if m.status not in ('upcoming', 'in_progress', 'innings_break') then
    perform private.raise_error('INVALID_TRANSITION', 'Only an upcoming or live match can be abandoned.');
  end if;
  update public.innings i set status = 'completed', end_reason = 'Match abandoned: ' || why
   where i.match_id = m.id and i.status = 'in_progress';
  delete from public.innings i
   where i.match_id = m.id and i.status = 'pending'
     and not exists (select 1 from public.ball_events b where b.innings_id = i.id);
  update public.matches x
     set status = 'abandoned', result_type = 'abandoned', winning_side = null, margin_runs = null,
         margin_wickets = null, result_text = 'Match abandoned: ' || why
   where x.id = m.id;
  delete from private.scoring_sessions s where s.match_id = m.id;
end;
$$;

create function public.undo_last_ball(innings_id uuid, session_id uuid)
returns uuid language sql security invoker set search_path = ''
as $$ select private.undo_last_ball_impl(innings_id, session_id); $$;
create function public.correct_ball(ball_id uuid, patch jsonb, session_id uuid)
returns public.ball_events language sql security invoker set search_path = ''
as $$ select private.correct_ball_impl(ball_id, patch, session_id); $$;
create function public.end_innings(innings_id uuid, reason text, session_id uuid)
returns void language sql security invoker set search_path = ''
as $$ select private.end_innings_impl(innings_id, reason, session_id); $$;
create function public.declare_innings(innings_id uuid, session_id uuid)
returns void language sql security invoker set search_path = ''
as $$ select private.declare_innings_impl(innings_id, session_id); $$;
create function public.complete_match(match_id uuid, session_id uuid)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.complete_match_impl(match_id, session_id); $$;
create function public.abandon_match(match_id uuid, reason text)
returns void language sql security invoker set search_path = ''
as $$ select private.abandon_match_impl(match_id, reason); $$;

comment on function public.undo_last_ball(uuid, uuid) is
  'Lock holder only. Deletes the highest-sequence ball of an in-progress innings and returns its id; the id '
  'is remembered so a later record_ball replay of it raises INVALID_BALL (reason UNDONE) instead of '
  're-inserting. INNINGS_NOT_IN_PROGRESS once the innings or match has ended (re-opening is not supported).';
comment on function public.correct_ball(uuid, jsonb, uuid) is
  'Patches one ball. Patchable keys: runs_off_bat, extras_type, extras_runs, noball_runs_type, '
  'is_boundary_four, is_boundary_six, dismissal_type, dismissed_player_id, fielder_id, fielder_substitute_name, '
  'fielder2_id, fielder2_substitute_name, batter_id, non_striker_id, bowler_id, commentary and the Tier-2 columns (need professional_scoring); any '
  'other key raises INVALID_INPUT. Over numbers are recomputed and every ball of the innings is re-validated '
  'against the state before it (INVALID_BALL with the record_ball reasons; nothing changes). Live match: lock '
  'holder with session_id. Completed/abandoned match: admin only, no lock (session_id ignored), audit source '
  'rpc:correct_ball_post_completion, result recomputed. The chase target follows a corrected first innings. '
  'Returns the corrected row.';
comment on function public.end_innings(uuid, text, uuid) is
  'Lock holder only. Completes the live innings with reason (1-200 characters, stored in end_reason). If '
  'another innings follows (2 per match, 4 in a test) it is created as pending (2-innings formats: target = '
  'innings runs incl. extras, penalties to the batting side and bonus_runs, + 1) and the match goes to '
  'innings_break; start it with start_innings.';
comment on function public.declare_innings(uuid, uuid) is
  'Lock holder only. As end_innings, with status declared.';
comment on function public.complete_match(uuid, uuid) is
  'Lock holder only. Every started innings must be completed or declared (never-started pending innings are '
  'removed). Writes result_type (win/loss from the club side, tie, draw, no_result when fewer than 2 innings '
  'had a legal ball), winning_side, margin_runs / margin_wickets and result_text, sets status completed, '
  'releases the scoring lock and notifies linked club players. Returns the result as JSON.';
comment on function public.abandon_match(uuid, text) is
  'Scorer, coach or admin; no scoring lock needed. Abandons an upcoming or live match: status and result_type '
  'abandoned, result_text "Match abandoned: <reason>" (1-200 characters), live innings closed, lock released.';

grant execute on function
  private.undo_last_ball_impl(uuid, uuid),
  private.correct_ball_impl(uuid, jsonb, uuid),
  private.end_innings_impl(uuid, text, uuid),
  private.declare_innings_impl(uuid, uuid),
  private.complete_match_impl(uuid, uuid),
  private.abandon_match_impl(uuid, text),
  public.undo_last_ball(uuid, uuid),
  public.correct_ball(uuid, jsonb, uuid),
  public.end_innings(uuid, text, uuid),
  public.declare_innings(uuid, uuid),
  public.complete_match(uuid, uuid),
  public.abandon_match(uuid, text)
  to authenticated;
