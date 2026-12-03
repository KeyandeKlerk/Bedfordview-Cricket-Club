-- Scoring extras for the scorer switch-over (P2a Task 14 rulings): revise_innings (DLS target / reduced overs),
-- list_scorers (handover targets), my_pending_handover, and scorer read access to players (names for the XI).

-- ── revise_innings: overs / target of a live or pending innings ─────────────────
-- Lock holder only. overs (1-100) sets innings.total_overs_override (never below the overs already started);
-- target (>= 0) sets innings.target together with is_dls. A null overs / target leaves that value alone (is_dls
-- is only written with a target). Lock order: match → session FOR SHARE → innings FOR UPDATE.
-- Audited through the innings audit_capture trigger (source rpc:revise_innings).
create function private.revise_innings_impl(innings_id uuid, overs int, target int, is_dls boolean, session_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  mid uuid;
  m public.matches;
  inn public.innings;
  legal int;
begin
  perform private.begin_rpc('revise_innings');
  perform private.assert_scorer();
  if revise_innings_impl.session_id is null then
    perform private.raise_error('INVALID_INPUT', 'session_id is required.');
  end if;
  if revise_innings_impl.overs is null and revise_innings_impl.target is null then
    perform private.raise_error('INVALID_INPUT', 'Give new overs, a new target, or both.');
  end if;
  if revise_innings_impl.overs is not null and revise_innings_impl.overs not between 1 and 100 then
    perform private.raise_error('INVALID_INPUT', 'Overs must be between 1 and 100.');
  end if;
  if revise_innings_impl.target is not null and revise_innings_impl.target < 0 then
    perform private.raise_error('INVALID_INPUT', 'The target cannot be negative.');
  end if;
  select i.match_id into mid from public.innings i where i.id = revise_innings_impl.innings_id;
  if mid is null then
    perform private.raise_error('NOT_FOUND', 'Innings not found.');
  end if;
  m := private.lock_match(mid);
  perform private.assert_lock_holder(m.id, revise_innings_impl.session_id);
  if m.status not in ('in_progress', 'innings_break') then
    perform private.raise_error('INVALID_TRANSITION', 'The match is not in progress.');
  end if;
  select * into inn from public.innings i where i.id = revise_innings_impl.innings_id and i.match_id = m.id for update;
  if not found then
    perform private.raise_error('NOT_FOUND', 'Innings not found.');
  end if;
  if inn.status not in ('in_progress', 'pending') then
    perform private.raise_error('INNINGS_NOT_IN_PROGRESS', 'Only a live or pending innings can be revised.');
  end if;
  if revise_innings_impl.overs is not null then
    legal := coalesce((private.innings_state(inn.id) ->> 'legal_balls')::int, 0);
    if revise_innings_impl.overs * 6 < legal then
      perform private.raise_error('INVALID_INPUT', format('%s legal balls have been bowled; overs cannot be fewer than %s.',
        legal, ceil(legal / 6.0)::int));
    end if;
  end if;
  update public.innings i
     set total_overs_override = coalesce(revise_innings_impl.overs, i.total_overs_override),
         target = coalesce(revise_innings_impl.target, i.target),
         is_dls = case when revise_innings_impl.target is null then i.is_dls else coalesce(revise_innings_impl.is_dls, false) end
   where i.id = inn.id;
end;
$$;

create function public.revise_innings(
  innings_id uuid, overs int default null, target int default null, is_dls boolean default false, session_id uuid default null)
returns void language sql security invoker set search_path = ''
as $$ select private.revise_innings_impl(innings_id, overs, target, is_dls, session_id); $$;

comment on function public.revise_innings(uuid, int, int, boolean, uuid) is
  'Lock holder only (scorer, with session_id). Revises a live or pending innings: overs (1-100) sets '
  'total_overs_override (not below the overs already started); target (>= 0) sets the target and is_dls (a DLS '
  'target is kept by later automatic target updates). Null overs / target leave that value unchanged. Errors: '
  'INVALID_INPUT, NOT_FOUND, NOT_LOCK_HOLDER, INVALID_TRANSITION (match not live), INNINGS_NOT_IN_PROGRESS.';

-- ── list_scorers: who scoring can be handed over to ─────────────────────────────
-- Scorer, coach or admin callers; every user holding scorer or admin, with the public display name of their linked
-- player (junior display rule) or 'Scorer'. No emails. A read: allowed while suspended.
create function private.list_scorers_impl()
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
    select u.uid, private.scorer_display_name(u.uid)
      from (select distinct ur.user_id as uid from public.user_roles ur where ur.role in ('scorer', 'admin')) u
     order by 2, 1;
end;
$$;

create function public.list_scorers()
returns table (user_id uuid, display_name text) language sql security invoker set search_path = ''
as $$ select * from private.list_scorers_impl(); $$;

comment on function public.list_scorers() is
  'Scorer, coach or admin callers (FORBIDDEN otherwise). Users holding the scorer or admin capability with a '
  'display name (their linked player''s public name, else ''Scorer''); no emails. A read: allowed while suspended.';

-- ── my_pending_handover: has the lock holder offered this match to me? ──────────
create function private.my_pending_handover_impl(match_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.begin_rpc('my_pending_handover');
  if (select auth.uid()) is null then
    return false;
  end if;
  return exists (
    select 1 from private.scoring_sessions s
     where s.match_id = my_pending_handover_impl.match_id
       and s.handover_to = (select auth.uid())
       and s.handover_requested_at >= now() - interval '5 minutes');
end;
$$;

create function public.my_pending_handover(match_id uuid)
returns boolean language sql security invoker set search_path = ''
as $$ select private.my_pending_handover_impl(match_id); $$;

comment on function public.my_pending_handover(uuid) is
  'True when the lock holder has offered this match''s scoring to the caller (request_handover) within the last '
  '5 minutes, so accept_handover will succeed. A read: allowed while suspended.';

-- ── players: scorers read every player row (XI names, juniors included) ─────────
-- players holds names and cricket attributes only; PII stays in player_private (policy unchanged).
alter policy players_select on public.players
  using ((select private.has_capability('admin')) or (select private.has_capability('coach'))
         or (select private.has_capability('scorer'))
         or id in (select private.guardian_player_ids())
         or (is_active and archived_at is null and not is_junior));

-- ── Grants ─────────────────────────────────────────────────────────────────────
revoke execute on function
  private.revise_innings_impl(uuid, int, int, boolean, uuid),
  private.list_scorers_impl(),
  private.my_pending_handover_impl(uuid),
  public.revise_innings(uuid, int, int, boolean, uuid),
  public.list_scorers(),
  public.my_pending_handover(uuid)
  from public, anon;
grant execute on function
  private.revise_innings_impl(uuid, int, int, boolean, uuid),
  private.list_scorers_impl(),
  private.my_pending_handover_impl(uuid),
  public.revise_innings(uuid, int, int, boolean, uuid),
  public.list_scorers(),
  public.my_pending_handover(uuid)
  to authenticated;
