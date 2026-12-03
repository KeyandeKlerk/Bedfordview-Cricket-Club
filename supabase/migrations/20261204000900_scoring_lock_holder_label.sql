-- Scoring lock: say who holds it in a way the refused scorer can act on.
-- LOCK_HELD named the holder through private.scorer_display_name, which is 'Scorer' for every account without a
-- player profile (it also feeds the PUBLIC match_scoring_status, so it must stay anonymous). Two such scorers were
-- indistinguishable, and a scorer refused by their OWN other tab or device was told to ask "Scorer" to hand over.
-- The refused caller always holds the scorer capability (assert_scorer runs first), the same audience as
-- list_scorers, so the detail now uses list_scorers' staff label, and names the caller's own session as such.

-- Staff-only scorer label: the linked player's public name, else 'Scorer (<email local part>)'. Never for anon.
create function private.scorer_staff_label(user_id uuid)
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
      where p.user_id = scorer_staff_label.user_id),
    'Scorer (' || coalesce(nullif(split_part((select a.email::text from auth.users a where a.id = scorer_staff_label.user_id), '@', 1), ''),
                           left(scorer_staff_label.user_id::text, 8)) || ')');
$$;
revoke all on function private.scorer_staff_label(uuid) from public, anon, authenticated;

create or replace function private.acquire_scoring_lock_impl(match_id uuid, session_id uuid)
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
    if holder = uid then
      -- The client keys its copy on this exact text (components/scorer/useScorerLock.ts SELF_HELD).
      perform private.raise_error('LOCK_HELD', 'Scoring is in progress in your other tab or device.');
    end if;
    perform private.raise_error('LOCK_HELD',
      'Scoring is in progress by ' || private.scorer_staff_label(holder) || '.');
  end if;
  return jsonb_build_object('held', true, 'expires_at', hb + interval '2 minutes');
end;
$$;
