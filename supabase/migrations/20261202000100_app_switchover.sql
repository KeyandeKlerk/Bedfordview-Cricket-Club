-- App switch-over additions (P2a spec §7.9 / §9a item 2): anon read of the innings openers, create_my_player,
-- award_penalty_runs, list_audit_events.

-- ── Anon: innings openers (match_players ids only, no names) ────────────────────
grant select (opening_striker_id, opening_non_striker_id, opening_bowler_id) on public.innings to anon;

-- ── create_my_player: adult self-registration (inactive until a coach/admin activates it) ──
create function private.create_my_player_impl(first_name text, last_name text, date_of_birth date, phone text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  em text := nullif(btrim((select auth.email())), '');
  fn text := btrim(coalesce(first_name, ''));
  ln text := btrim(coalesce(last_name, ''));
  pid uuid;
begin
  perform private.begin_rpc('create_my_player');
  if uid is null then
    perform private.raise_error('NOT_AUTHENTICATED', 'Sign in required.');
  end if;
  perform private.assert_writable();
  -- The limiter keys on auth.uid() for signed-in callers.
  perform private.check_rate_limit('create_my_player', 5, interval '1 hour');
  -- Serialise per user so two concurrent calls cannot both pass the linked-player check.
  perform pg_advisory_xact_lock(hashtextextended('create_my_player:' || uid::text, 0));
  if exists (select 1 from public.players p where p.user_id = uid) then
    perform private.raise_error('CLAIM_EXISTS', 'Your account is already linked to a player.');
  end if;
  if fn = '' or ln = '' or length(fn) > 100 or length(ln) > 100 then
    perform private.raise_error('INVALID_INPUT', 'First and last name are required (at most 100 characters each).');
  end if;
  if date_of_birth is null or date_of_birth > current_date - interval '18 years' then
    perform private.raise_error('INVALID_INPUT',
      'You must be 18 or over to create your own profile; a parent or guardian adds a junior as a dependant.');
  end if;
  insert into public.players (user_id, first_name, last_name, is_junior, is_active)
  values (uid, fn, ln, false, false) returning id into pid;
  -- player_private_validate checks phone and date of birth; the row exists via the players insert trigger.
  update public.player_private pp
     set email = em, phone = nullif(btrim(create_my_player_impl.phone), ''),
         date_of_birth = create_my_player_impl.date_of_birth
   where pp.player_id = pid;
  return pid;
end;
$$;

create function public.create_my_player(first_name text, last_name text, date_of_birth date, phone text default null)
returns uuid language sql security invoker set search_path = ''
as $$ select private.create_my_player_impl(first_name, last_name, date_of_birth, phone); $$;

comment on function public.create_my_player(text, text, date, text) is
  'Signed-in caller with no linked player creates their own player profile: an INACTIVE, non-junior player linked '
  'to auth.uid() plus its player_private row (email = the account email). A coach or admin activates it '
  '(players.is_active). INVALID_INPUT unless the date of birth is at least 18 years ago (juniors go through '
  'add_dependant); CLAIM_EXISTS if the account already has a linked player. Rate limited to 5 calls per hour.';

-- ── award_penalty_runs: penalty runs to a side's innings (bonus_runs) ──────────────
-- Target innings of the side: its live or pending innings; else, while the other side is batting, the side's next
-- innings is created pending (end_innings / close_innings then keeps it and sets its target); else its latest
-- finished innings. A chase target follows (private.set_next_target, innings 1 only; DLS targets are left alone).
create function private.award_penalty_runs_impl(
  match_id uuid, to_side public.team_side, runs int, reason text, session_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.matches;
  latest public.innings;
  target public.innings;
begin
  perform private.begin_rpc('award_penalty_runs');
  perform private.assert_scorer();
  perform private.assert_writable();
  if award_penalty_runs_impl.session_id is null then
    perform private.raise_error('INVALID_INPUT', 'session_id is required.');
  end if;
  if award_penalty_runs_impl.to_side is null
     or award_penalty_runs_impl.runs is null or award_penalty_runs_impl.runs not between 1 and 10 then
    perform private.raise_error('INVALID_INPUT', 'Penalty runs must be between 1 and 10, awarded to home or away.');
  end if;
  if length(btrim(coalesce(award_penalty_runs_impl.reason, ''))) not between 1 and 200 then
    perform private.raise_error('INVALID_INPUT', 'A reason (1-200 characters) is required.');
  end if;
  m := private.lock_match(award_penalty_runs_impl.match_id);
  perform private.assert_lock_holder(m.id, award_penalty_runs_impl.session_id);
  if m.status in ('completed', 'abandoned') then
    perform private.raise_error('MATCH_COMPLETED', 'This match has finished.');
  end if;
  if m.status = 'upcoming' then
    perform private.raise_error('INVALID_TRANSITION', 'The match has not started.');
  end if;

  select * into latest from public.innings i where i.match_id = m.id
   order by i.innings_number desc limit 1 for update;
  if not found then
    perform private.raise_error('INVALID_TRANSITION', 'No innings has been started.');
  end if;

  select * into target from public.innings i
   where i.match_id = m.id and i.batting_side = award_penalty_runs_impl.to_side
     and i.status in ('in_progress', 'pending')
   order by i.innings_number desc limit 1 for update;
  if not found then
    if latest.status = 'in_progress' and latest.innings_number < private.max_innings(m.match_format) then
      insert into public.innings (match_id, innings_number, batting_side, status)
      values (m.id, latest.innings_number + 1, award_penalty_runs_impl.to_side, 'pending')
      returning * into target;
    else
      select * into target from public.innings i
       where i.match_id = m.id and i.batting_side = award_penalty_runs_impl.to_side
       order by i.innings_number desc limit 1 for update;
      if not found then
        perform private.raise_error('INVALID_INPUT', 'That side has no innings to award the penalty to.');
      end if;
    end if;
  end if;

  update public.innings i set bonus_runs = i.bonus_runs + award_penalty_runs_impl.runs where i.id = target.id;
  if target.innings_number = 1 then
    perform private.set_next_target(target.id);
  end if;
end;
$$;

create function public.award_penalty_runs(match_id uuid, to_side public.team_side, runs int, reason text, session_id uuid)
returns void language sql security invoker set search_path = ''
as $$ select private.award_penalty_runs_impl(match_id, to_side, runs, reason, session_id); $$;

comment on function public.award_penalty_runs(uuid, public.team_side, int, text, uuid) is
  'Lock holder only (scorer, with session_id). Awards 1-10 penalty runs to the side''s innings (innings.bonus_runs): '
  'its live or pending innings; while the other side is batting its next innings is created pending (end_innings '
  'then keeps it); otherwise its latest finished innings. The chase target follows a first-innings award. A '
  'reason (1-200 characters) is required but not stored. MATCH_COMPLETED once the match has finished.';

-- close_innings (20261201000500) inserts the next pending innings; award_penalty_runs may have created it
-- already (holding bonus_runs), so keep that row and only refresh its provisional side.
create or replace function private.close_innings(innings_id uuid, new_status public.innings_status, reason text, session_id uuid)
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
            'pending')
    on conflict (match_id, innings_number) do update set batting_side = excluded.batting_side;
    perform private.set_next_target(inn.id);
    update public.matches x set status = 'innings_break' where x.id = m.id;
  end if;
end;
$$;

-- ── list_audit_events: admin-only, filtered and paged in SQL ───────────────────
create function private.list_audit_events_impl(
  f_table text, f_record text, f_actor uuid, f_from timestamptz, f_to timestamptz,
  f_limit int, f_before bigint)
returns table (id bigint, occurred_at timestamptz, txid bigint, actor_user_id uuid, actor_roles text[],
               actor_kind text, source text, request_id text, table_name text, record_id text, action text,
               old_values jsonb, new_values jsonb, changed_fields text[])
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.begin_rpc('list_audit_events');
  if (select auth.uid()) is null then
    perform private.raise_error('NOT_AUTHENTICATED', 'Sign in required.');
  end if;
  if not (select private.has_capability('admin')) then
    perform private.raise_error('FORBIDDEN', 'Only an admin can read the audit log.');
  end if;
  return query
    select l.id, l.occurred_at, l.txid, l.actor_user_id, l.actor_roles, l.actor_kind, l.source, l.request_id,
           l.table_name, l.record_id, l.action, l.old_values, l.new_values, l.changed_fields
      from audit.log l
     where (list_audit_events_impl.f_table is null or l.table_name = list_audit_events_impl.f_table)
       and (list_audit_events_impl.f_record is null or l.record_id = list_audit_events_impl.f_record)
       and (list_audit_events_impl.f_actor is null or l.actor_user_id = list_audit_events_impl.f_actor)
       and (list_audit_events_impl.f_from is null or l.occurred_at >= list_audit_events_impl.f_from)
       and (list_audit_events_impl.f_to is null or l.occurred_at <= list_audit_events_impl.f_to)
       and (list_audit_events_impl.f_before is null or l.id < list_audit_events_impl.f_before)
     order by l.id desc
     limit least(greatest(coalesce(list_audit_events_impl.f_limit, 50), 1), 200);
end;
$$;

create function public.list_audit_events(
  table_name text default null, record_id text default null, actor uuid default null,
  from_ts timestamptz default null, to_ts timestamptz default null,
  page_size int default 50, before_id bigint default null)
returns setof public.audit_events
language sql
security invoker
set search_path = ''
as $$ select * from private.list_audit_events_impl(table_name, record_id, actor, from_ts, to_ts, page_size, before_id); $$;

comment on function public.list_audit_events(text, text, uuid, timestamptz, timestamptz, int, bigint) is
  'Admin only (FORBIDDEN otherwise). Audit events newest first (id desc), filtered by table_name, record_id, '
  'actor (actor_user_id) and an occurred_at range; page with before_id (the last id of the previous page); '
  'page_size is clamped to 1-200 (default 50). A read: allowed while the club is suspended.';

-- ── Grants ─────────────────────────────────────────────────────────────────────
grant execute on function
  private.create_my_player_impl(text, text, date, text),
  private.award_penalty_runs_impl(uuid, public.team_side, int, text, uuid),
  private.list_audit_events_impl(text, text, uuid, timestamptz, timestamptz, int, bigint),
  public.create_my_player(text, text, date, text),
  public.award_penalty_runs(uuid, public.team_side, int, text, uuid),
  public.list_audit_events(text, text, uuid, timestamptz, timestamptz, int, bigint)
  to authenticated;
