-- Matches and scoring become modules (roadmap 1.4), and modules may need others.

create or replace function private.known_features()
returns text[]
language sql
immutable
set search_path = ''
as $$ select array['matches', 'scoring', 'professional_scoring', 'analytics', 'shop', 'memberships', 'juniors', 'team_management', 'media'] $$;

-- Every existing client has both today.
select set_config('app.source', 'migration:matches_scoring_modules', true);
update public.club_entitlements set features = features || '{"matches": true, "scoring": true}'::jsonb;

-- What each module needs. Mirrored by MODULE_NEEDS in scripts/lib/modules.mjs (parity-tested).
create function private.module_needs()
returns jsonb
language sql
immutable
set search_path = ''
as $$ select '{"scoring": "matches", "professional_scoring": "scoring", "analytics": "scoring", "team_management": "matches"}'::jsonb $$;

create or replace function private.check_entitlement_features()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  unknown text;
  broken text;
begin
  if jsonb_typeof(new.features) <> 'object' then
    perform private.raise_error('INVALID_INPUT', 'entitlements.features must be a JSON object.');
  end if;
  select string_agg(k, ', ' order by k) into unknown
    from jsonb_object_keys(new.features) k
   where k <> all (private.known_features());
  if unknown is not null then
    perform private.raise_error('INVALID_INPUT', 'Unknown entitlement feature(s): ' || unknown
      || '. Known: ' || array_to_string(private.known_features(), ', ') || '.');
  end if;
  select string_agg(n.key || ' needs ' || n.value, ', ' order by n.key) into broken
    from jsonb_each_text(private.module_needs()) n
   where new.features -> n.key = 'true'::jsonb and new.features -> n.value is distinct from 'true'::jsonb;
  if broken is not null then
    perform private.raise_error('INVALID_INPUT', 'Modules missing what they need: ' || broken || '.');
  end if;
  return new;
end;
$$;

-- ══ Matches off: nothing new in the fixture list or what it is built from ═══════════════════════════
alter policy seasons_insert on public.seasons with check ((select private.has_capability('admin')) and (select private.club_writable()) and (select private.feature_enabled('matches')));
alter policy seasons_update on public.seasons using ((select private.has_capability('admin')) and (select private.club_writable()) and (select private.feature_enabled('matches'))) with check ((select private.has_capability('admin')) and (select private.club_writable()) and (select private.feature_enabled('matches')));
alter policy seasons_delete on public.seasons using ((select private.has_capability('admin')) and (select private.club_writable()) and (select private.feature_enabled('matches')));
alter policy competitions_insert on public.competitions with check ((select private.has_capability('admin')) and (select private.club_writable()) and (select private.feature_enabled('matches')));
alter policy competitions_update on public.competitions using ((select private.has_capability('admin')) and (select private.club_writable()) and (select private.feature_enabled('matches'))) with check ((select private.has_capability('admin')) and (select private.club_writable()) and (select private.feature_enabled('matches')));
alter policy competitions_delete on public.competitions using ((select private.has_capability('admin')) and (select private.club_writable()) and (select private.feature_enabled('matches')));
alter policy grounds_insert on public.grounds with check ((select private.has_capability('admin')) and (select private.club_writable()) and (select private.feature_enabled('matches')));
alter policy grounds_update on public.grounds using ((select private.has_capability('admin')) and (select private.club_writable()) and (select private.feature_enabled('matches'))) with check ((select private.has_capability('admin')) and (select private.club_writable()) and (select private.feature_enabled('matches')));
alter policy grounds_delete on public.grounds using ((select private.has_capability('admin')) and (select private.club_writable()) and (select private.feature_enabled('matches')));
alter policy opponents_insert on public.opponents with check ((select private.has_capability('admin')) and (select private.club_writable()) and (select private.feature_enabled('matches')));
alter policy opponents_update on public.opponents using ((select private.has_capability('admin')) and (select private.club_writable()) and (select private.feature_enabled('matches'))) with check ((select private.has_capability('admin')) and (select private.club_writable()) and (select private.feature_enabled('matches')));
alter policy opponents_delete on public.opponents using ((select private.has_capability('admin')) and (select private.club_writable()) and (select private.feature_enabled('matches')));
alter policy teams_insert on public.teams with check ((select private.has_capability('admin')) and (select private.club_writable()) and (select private.feature_enabled('matches')));
alter policy teams_update on public.teams using ((select private.has_capability('admin')) and (select private.club_writable()) and (select private.feature_enabled('matches'))) with check ((select private.has_capability('admin')) and (select private.club_writable()) and (select private.feature_enabled('matches')));
alter policy teams_delete on public.teams using ((select private.has_capability('admin')) and (select private.club_writable()) and (select private.feature_enabled('matches')));
-- The coach limit of 2.4 (20261223000100) stays in both.
alter policy matches_insert on public.matches with check (status = 'upcoming' and ((select private.coaches_all()) or team_id in (select private.coached_team_ids())) and (select private.club_writable()) and (select private.feature_enabled('matches'))
              and (availability_window_id is null or (select private.coaches_all()) or availability_window_id in (select private.coached_window_ids())));
alter policy matches_update on public.matches using (status = 'upcoming' and ((select private.coaches_all()) or team_id in (select private.coached_team_ids())) and (select private.club_writable()) and (select private.feature_enabled('matches')))
  with check (status = 'upcoming' and ((select private.coaches_all()) or team_id in (select private.coached_team_ids())) and (select private.club_writable()) and (select private.feature_enabled('matches'))
              and (availability_window_id is null or (select private.coaches_all()) or availability_window_id in (select private.coached_window_ids())));
alter policy matches_delete on public.matches using (status = 'upcoming' and (select private.has_capability('admin')) and (select private.club_writable()) and (select private.feature_enabled('matches')));
alter policy opposition_players_update on public.opposition_players using ((select private.has_capability('admin')) and (select private.club_writable()) and (select private.feature_enabled('matches'))) with check ((select private.has_capability('admin')) and (select private.club_writable()) and (select private.feature_enabled('matches')));

-- ══ Scoring off: no new match is scored; one under way is finished ══════════════════════════════════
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
  -- A match already under way can be finished with scoring off; a new one cannot be started.
  if (private.lock_match(acquire_scoring_lock_impl.match_id)).status = 'upcoming' then
    perform private.assert_writable('scoring');
  end if;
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

create or replace function private.start_match_impl(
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
  perform private.assert_writable('scoring');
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

-- ══ A result entered by hand ════════════════════════════════════════════════════════════════════════
alter table public.matches
  add column our_score text check (length(our_score) between 1 and 30),
  add column their_score text check (length(their_score) between 1 and 30);
comment on column public.matches.our_score is 'Entered by hand with the result, for example 150/6 (20). Null for a scored match.';
grant select (our_score, their_score) on public.matches to anon;

create function private.record_match_result_impl(match_id uuid, result jsonb)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.matches;
  kind public.match_result_type;
  runs int;
  wkts int;
  ours text := nullif(btrim(coalesce(result ->> 'our_score', '')), '');
  theirs text := nullif(btrim(coalesce(result ->> 'their_score', '')), '');
  winner public.team_side;
  txt text;
  uid uuid;
begin
  perform private.begin_rpc('record_match_result');
  if (select auth.uid()) is null then
    perform private.raise_error('NOT_AUTHENTICATED', 'Sign in required.');
  end if;
  perform private.assert_writable('matches');
  if not private.has_capability('coach') then
    perform private.raise_error('FORBIDDEN', 'Only a coach or admin can enter a result.');
  end if;
  begin
    kind := (result ->> 'result_type')::public.match_result_type;
    runs := (result ->> 'margin_runs')::int;
    wkts := (result ->> 'margin_wickets')::int;
  exception when data_exception then
    perform private.raise_error('INVALID_INPUT', 'That result is not valid.');
  end;
  if kind is null or length(coalesce(ours, '')) > 30 or length(coalesce(theirs, '')) > 30
     or (runs is not null and wkts is not null)
     or (kind not in ('win', 'loss') and coalesce(runs, wkts) is not null)
     or coalesce(runs, 1) not between 1 and 2000 or coalesce(wkts, 1) not between 1 and 15 then
    perform private.raise_error('INVALID_INPUT', 'That result is not valid.');
  end if;
  m := private.lock_match(record_match_result_impl.match_id);
  if not private.coaches_team(m.team_id) then
    perform private.raise_error('NOT_YOUR_TEAM', 'You do not coach this team.');
  end if;
  if m.status in ('in_progress', 'innings_break') or exists (select 1 from public.innings i where i.match_id = m.id) then
    perform private.raise_error('INVALID_TRANSITION', 'This match was scored, so its result comes from the scorecard.');
  end if;
  if exists (select 1 from private.scoring_sessions s where s.match_id = m.id and s.heartbeat_at > now() - interval '2 minutes') then
    perform private.raise_error('LOCK_HELD', 'Someone has this match open for scoring.');
  end if;
  if m.status = 'cancelled' then
    perform private.raise_error('INVALID_TRANSITION', 'This match was cancelled.');
  end if;
  if m.match_date > now() then
    perform private.raise_error('INVALID_TRANSITION', 'This match has not started yet.');
  end if;
  winner := case kind when 'win' then m.our_team_side
                      when 'loss' then case m.our_team_side when 'home' then 'away'::public.team_side else 'home'::public.team_side end end;
  txt := case kind when 'tie' then 'Match tied' when 'draw' then 'Match drawn' when 'no_result' then 'No result' when 'abandoned' then 'Match abandoned'
         else case kind when 'win' then (select s.short_name from public.club_settings s)
                        else (select o.canonical_name from public.opponents o where o.id = m.opponent_id) end
              || ' won'
              || case when runs is not null then ' by ' || runs || ' run' || case when runs = 1 then '' else 's' end
                      when wkts is not null then ' by ' || wkts || ' wicket' || case when wkts = 1 then '' else 's' end
                      else '' end end;
  update public.matches x
     set status = case kind when 'abandoned' then 'abandoned'::public.match_status else 'completed'::public.match_status end,
         result_type = kind, winning_side = winner, margin_runs = runs, margin_wickets = wkts, result_text = txt,
         our_score = ours, their_score = theirs
   where x.id = m.id;
  -- The picked players hear once, with the first result; a correction is not announced again.
  for uid in
    select distinct p.user_id from public.selections s join public.players p on p.id = s.player_id
     where s.match_id = m.id and s.announced_at is not null and s.status in ('selected', 'confirmed') and p.user_id is not null
  loop
    perform private.notify(uid, 'match_completed', 'Match result', txt, jsonb_build_object('match_id', m.id),
      'match_completed:' || m.id || ':' || uid);
  end loop;
  return txt;
end;
$$;
create function public.record_match_result(match_id uuid, result jsonb)
returns text
language sql
set search_path = ''
as $$ select private.record_match_result_impl(match_id, result); $$;
comment on function public.record_match_result(uuid, jsonb) is
  'Coach or admin: the result of a match that was not scored here. {result_type, margin_runs | margin_wickets, our_score, their_score}. Can be corrected the same way. Returns the result text.';
revoke execute on function private.record_match_result_impl(uuid, jsonb), public.record_match_result(uuid, jsonb) from public, anon;
grant execute on function private.record_match_result_impl(uuid, jsonb) to authenticated;
grant execute on function public.record_match_result(uuid, jsonb) to authenticated, service_role;
