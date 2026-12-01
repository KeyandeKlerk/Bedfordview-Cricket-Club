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

  if start_innings_impl.innings_no is distinct from coalesce(prev.innings_number, 0) + 1
     or start_innings_impl.innings_no > 4 then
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

  insert into public.innings (match_id, innings_number, batting_side, status,
                              opening_striker_id, opening_non_striker_id, opening_bowler_id)
  values (m.id, start_innings_impl.innings_no, bat_side, 'in_progress',
          start_innings_impl.striker_id, start_innings_impl.non_striker_id, start_innings_impl.bowler_id)
  returning id into result;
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
  'before its first ball replaces the openers. Returns the innings id.';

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
create function private.innings_state(innings_id uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with i as (
    select x.id, m.free_hit_on_no_ball
      from public.innings x join public.matches m on m.id = x.match_id
     where x.id = innings_state.innings_id
  ), b as (
    select e.sequence_number, e.bowler_id, e.extras_type, e.is_non_delivery, e.dismissal_type, e.dismissed_player_id,
           private.is_legal_delivery(e.extras_type, e.is_non_delivery) as legal,
           coalesce(count(*) filter (where private.is_legal_delivery(e.extras_type, e.is_non_delivery))
             over (order by e.sequence_number rows between unbounded preceding and 1 preceding), 0)::int / 6 as ov
      from public.ball_events e
     where e.innings_id = innings_state.innings_id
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

-- The only write path for ball_events. Order: scorer capability → idempotent replay (a read-only no-op with
-- no further checks, so an offline replay succeeds even after the lock moved on, the club was suspended or
-- an entitlement changed) → billing + Tier-2 feature (assert_writable) → match row → session row
-- FOR SHARE → innings row FOR UPDATE (lock order shared with amend_match_setup and start_innings) →
-- in-progress → expected_sequence → validation → insert. The innings FOR UPDATE serialises concurrent
-- callers on one innings, so of two calls with the same expected_sequence exactly one succeeds.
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
  bat_side public.team_side;
  side_size int;
  wickets int;
  all_out boolean;
  is_penalty boolean;
  outs uuid[];
  either_end constant public.dismissal_type[] := array['run_out', 'obstructing_field', 'retired_hurt', 'retired_out', 'timed_out']::public.dismissal_type[];
  no_ball_outs constant public.dismissal_type[] := array['run_out', 'obstructing_field', 'handled_ball']::public.dismissal_type[];
  retirements constant public.dismissal_type[] := array['retired_hurt', 'retired_out', 'timed_out']::public.dismissal_type[];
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
  perform private.assert_lock_holder(m.id, record_ball_impl.session_id);
  select * into inn from public.innings i where i.id = r.innings_id and i.match_id = m.id for update;
  if not found then
    -- Removed by amend_match_setup while this call waited for the match row.
    perform private.raise_error('NOT_FOUND', 'The innings no longer exists; the match setup was amended.');
  end if;
  -- A concurrent replay of the same id may have committed while this call waited.
  select * into existing from public.ball_events b where b.id = r.id;
  if found then
    if existing.innings_id <> r.innings_id then
      perform private.raise_error('INVALID_INPUT', 'This ball id is already used in another innings.');
    end if;
    return existing;
  end if;
  if inn.status <> 'in_progress' or m.status <> 'in_progress' then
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

  -- Innings complete. Penalty events are exempt: MCC Law 41 penalty runs may be awarded after the final
  -- ball or wicket. Retirements are not exempt.
  bat_side := inn.batting_side;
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
  'checks), in another innings raises INVALID_INPUT. expected_sequence must be the current max + 1, else '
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
