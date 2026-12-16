-- Coaches limited to their own teams, and to the private details of their own players (roadmap 2.4).
-- Off (the default) changes nothing. Admins are never limited. Scoring is a separate right and is not limited.

alter table public.club_settings add column limit_coaches_to_teams boolean not null default false;
comment on column public.club_settings.limit_coaches_to_teams is
  'On: a coach works with the teams in team_staff only, and reads private details of those teams'' players only.';
grant select (limit_coaches_to_teams), update (limit_coaches_to_teams) on public.club_settings to authenticated;

create table public.team_staff (
  team_id uuid not null references public.teams(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (team_id, user_id)
);
create index team_staff_user_id_idx on public.team_staff (user_id);
alter table public.team_staff enable row level security;
create policy team_staff_select on public.team_staff for select to authenticated
  using (user_id = (select auth.uid()) or (select private.has_capability('admin')));
grant select on public.team_staff to authenticated;
grant select, insert, update, delete on public.team_staff to service_role;
select private.attach_audit('public.team_staff');

-- Losing the coach role ends the link to the teams: getting the role back later must not bring old teams back.
create function private.coach_role_removed()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.team_staff ts where ts.user_id = old.user_id;
  return null;
end;
$$;
revoke all on function private.coach_role_removed() from public;
create trigger user_roles_leave_teams after delete on public.user_roles
  for each row when (old.role = 'coach') execute function private.coach_role_removed();

-- ══ The questions every rule asks ═════════════════════════════════════════════════════════════════
-- A coach without limits: the club does not limit coaches, or the caller is an admin.
create function private.coaches_all()
returns boolean language sql stable security definer set search_path = ''
as $$
  select private.has_capability('coach')
     and (private.has_capability('admin')
          or coalesce((select not c.limit_coaches_to_teams from public.club_settings c limit 1), false));
$$;

create function private.coached_team_ids()
returns setof uuid language sql stable security definer set search_path = ''
as $$
  select tm.id from public.teams tm where (select private.coaches_all())
  union
  select ts.team_id from public.team_staff ts
   where ts.user_id = (select auth.uid()) and (select private.has_capability('coach'));
$$;

create function private.coaches_team(team_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select coaches_team.team_id in (select private.coached_team_ids()); $$;

-- Seasons whose squads and sides count: active, or not over yet.
create function private.open_season_ids()
returns setof uuid language sql stable security definer set search_path = ''
as $$ select s.id from public.seasons s where s.is_active or s.end_date >= current_date; $$;

-- A limited coach's players: in the squad of one of their teams, or picked for one of its matches.
create function private.coached_player_ids()
returns setof uuid language sql stable security definer set search_path = ''
as $$
  select tp.player_id from public.team_players tp
   where tp.team_id in (select private.coached_team_ids()) and tp.season_id in (select private.open_season_ids())
  union
  select s.player_id from public.selections s join public.matches m on m.id = s.match_id
   where m.team_id in (select private.coached_team_ids()) and m.season_id in (select private.open_season_ids())
     and s.status <> 'withdrawn';
$$;

create function private.coached_match_ids()
returns setof uuid language sql stable security definer set search_path = ''
as $$ select m.id from public.matches m where m.team_id in (select private.coached_team_ids()); $$;

-- Players a coach may change: their own, and those in no squad (a new registration belongs to no team yet).
create function private.coach_editable_player_ids()
returns setof uuid language sql stable security definer set search_path = ''
as $$
  select p.id from public.players p
   where (select private.coaches_all())
      or p.id in (select private.coached_player_ids())
      or (exists (select 1 from private.coached_team_ids())
          and not exists (select 1 from public.team_players tp
                           where tp.player_id = p.id and tp.season_id in (select private.open_season_ids())));
$$;

-- Requests whose answers a coach may read: sent to everyone or to one of their teams, or with one of their matches.
create function private.coached_window_ids()
returns setof uuid language sql stable security definer set search_path = ''
as $$
  select w.id from public.availability_windows w
   where exists (select 1 from private.coached_team_ids())
     and (w.team_ids is null
          or w.team_ids && array(select private.coached_team_ids())
          or exists (select 1 from public.matches m
                      where m.availability_window_id = w.id and m.team_id in (select private.coached_team_ids())));
$$;

-- A request a limited coach may send or change: to their own teams only.
create function private.coaches_audience(team_ids uuid[])
returns boolean language sql stable security definer set search_path = ''
as $$
  select private.coaches_all()
      or coalesce(cardinality(coaches_audience.team_ids) > 0
                  and coaches_audience.team_ids <@ array(select private.coached_team_ids()), false);
$$;

revoke all on function private.coaches_all(), private.coached_team_ids(), private.coaches_team(uuid), private.open_season_ids(),
  private.coached_match_ids(), private.coached_player_ids(), private.coach_editable_player_ids(), private.coached_window_ids(), private.coaches_audience(uuid[]) from public, anon;
grant execute on function private.coaches_all(), private.coached_team_ids(), private.coaches_team(uuid), private.open_season_ids(),
  private.coached_match_ids(), private.coached_player_ids(), private.coach_editable_player_ids(), private.coached_window_ids(), private.coaches_audience(uuid[]) to authenticated, service_role;

-- ══ Row rules ═════════════════════════════════════════════════════════════════════════════════════
alter policy player_private_select on public.player_private
  using (player_id in (select private.guardian_player_ids()) or (select private.coaches_all()) or (select private.has_capability('admin'))
         or player_id in (select private.coached_player_ids()));
alter policy player_guardians_select on public.player_guardians
  using (guardian_user_id = (select auth.uid()) or (select private.coaches_all()) or (select private.has_capability('admin'))
         or player_id in (select private.coached_player_ids()));
alter policy consents_select on public.consents
  using (subject_player_id in (select private.guardian_player_ids()) or given_by_user_id = (select auth.uid())
         or (select private.coaches_all()) or (select private.has_capability('admin'))
         or subject_player_id in (select private.coached_player_ids()));
alter policy player_availability_select on public.player_availability
  using (player_id in (select private.guardian_player_ids()) or (select private.coaches_all()) or (select private.has_capability('admin'))
         or player_id in (select private.coached_player_ids()) or window_id in (select private.coached_window_ids()));

-- A withdrawal reason is free text and can be medical. Announced sides stay public through public_selections.
alter policy selections_select on public.selections
  using ((select private.has_capability('admin')) or (select private.coaches_all()) or (select private.has_capability('scorer')) or (select private.has_capability('shop'))
         or match_id in (select private.coached_match_ids()) or player_id in (select private.coached_player_ids())
         or (announced_at is not null and player_id in (select private.guardian_player_ids())));

alter policy players_insert on public.players
  with check (((select private.has_capability('admin')) or exists (select 1 from private.coached_team_ids()) or (select private.coaches_all()))
              and (select private.club_writable()) and (not is_junior or (select private.feature_enabled('juniors'))));
alter policy players_update on public.players
  using (((select private.has_capability('admin')) or id in (select private.coach_editable_player_ids())) and (select private.club_writable()))
  with check (((select private.has_capability('admin')) or id in (select private.coach_editable_player_ids())) and (select private.club_writable()));

alter policy matches_insert on public.matches
  with check (status = 'upcoming' and ((select private.coaches_all()) or team_id in (select private.coached_team_ids())) and (select private.club_writable())
              and (availability_window_id is null or (select private.coaches_all()) or availability_window_id in (select private.coached_window_ids())));
-- The link to a request is checked against the requests readable before the change, so it cannot open another team's.
alter policy matches_update on public.matches
  using (status = 'upcoming' and ((select private.coaches_all()) or team_id in (select private.coached_team_ids())) and (select private.club_writable()))
  with check (status = 'upcoming' and ((select private.coaches_all()) or team_id in (select private.coached_team_ids())) and (select private.club_writable())
              and (availability_window_id is null or (select private.coaches_all()) or availability_window_id in (select private.coached_window_ids())));

alter policy availability_windows_insert on public.availability_windows
  with check (private.coaches_audience(team_ids) and (select private.club_writable()) and (select private.feature_enabled('team_management')));
alter policy availability_windows_update on public.availability_windows
  using (private.coaches_audience(team_ids) and (select private.club_writable()) and (select private.feature_enabled('team_management')))
  with check (private.coaches_audience(team_ids) and (select private.club_writable()) and (select private.feature_enabled('team_management')));

-- ══ Who coaches what ══════════════════════════════════════════════════════════════════════════════
-- `expected` is the list the admin was looking at: only the difference is applied, so two admins do not undo each other.
create function private.save_team_coaches_impl(team_id uuid, user_ids uuid[], expected uuid[])
returns int language plpgsql security definer set search_path = ''
as $$
declare
  wanted uuid[] := array(select distinct x from unnest(user_ids) x where x is not null);
begin
  perform private.begin_rpc('save_team_coaches');
  if (select auth.uid()) is null then
    perform private.raise_error('NOT_AUTHENTICATED', 'Sign in required.');
  end if;
  perform private.assert_writable();
  if not private.has_capability('admin') then
    perform private.raise_error('FORBIDDEN', 'Only an admin can choose a team''s coaches.');
  end if;
  perform 1 from public.teams tm where tm.id = save_team_coaches_impl.team_id for update;
  if not found then
    perform private.raise_error('NOT_FOUND', 'That team no longer exists.');
  end if;
  if (select count(*) from public.user_roles r where r.user_id = any (wanted) and r.role = 'coach') <> cardinality(wanted) then
    perform private.raise_error('INVALID_INPUT', 'Only someone with the coach role can coach a team.');
  end if;
  delete from public.team_staff ts where ts.team_id = save_team_coaches_impl.team_id and ts.user_id <> all (wanted)
     and (expected is null or ts.user_id = any (expected));
  insert into public.team_staff (team_id, user_id) select save_team_coaches_impl.team_id, x from unnest(wanted) x
   where expected is null or x <> all (expected) on conflict do nothing;
  return (select count(*) from public.team_staff ts where ts.team_id = save_team_coaches_impl.team_id);
end;
$$;
create function public.save_team_coaches(team_id uuid, user_ids uuid[], expected uuid[] default null)
returns int language sql security invoker set search_path = ''
as $$ select private.save_team_coaches_impl(team_id, user_ids, expected); $$;

create function private.list_coaches_impl()
returns table (user_id uuid, name text, team_ids uuid[])
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.begin_rpc('list_coaches');
  if (select auth.uid()) is null then
    perform private.raise_error('NOT_AUTHENTICATED', 'Sign in required.');
  end if;
  if not private.has_capability('admin') then
    perform private.raise_error('FORBIDDEN', 'Only an admin can list coaches.');
  end if;
  return query
    select r.user_id, private.safeguarding_person_name(r.user_id),
           array(select ts.team_id from public.team_staff ts where ts.user_id = r.user_id order by 1)
      from public.user_roles r where r.role = 'coach' order by lower(private.safeguarding_person_name(r.user_id)), 1;
end;
$$;
create function public.list_coaches()
returns table (user_id uuid, name text, team_ids uuid[]) language sql security invoker set search_path = ''
as $$ select * from private.list_coaches_impl(); $$;

-- For the screens. Null = not limited.
create function public.my_coached_teams()
returns uuid[] language sql stable security invoker set search_path = ''
as $$ select case when (select private.has_capability('coach')) and not (select private.coaches_all())
                  then array(select private.coached_team_ids()) end; $$;
create function public.my_editable_players()
returns setof uuid language sql stable security invoker set search_path = ''
as $$ select x from private.coach_editable_player_ids() x order by x; $$;

-- Which players have a guardian, not who: a coach needs it to know who can answer a request.
create function private.guarded_player_ids()
returns setof uuid language sql stable security definer set search_path = ''
as $$ select distinct g.player_id from public.player_guardians g where (select private.has_capability('coach')); $$;
create function public.list_guarded_players()
returns setof uuid language sql stable security invoker set search_path = ''
as $$ select x from private.guarded_player_ids() x order by x; $$;

revoke all on function private.save_team_coaches_impl(uuid, uuid[], uuid[]), public.save_team_coaches(uuid, uuid[], uuid[]), private.list_coaches_impl(), public.list_coaches(),
  public.my_coached_teams(), public.my_editable_players(), private.guarded_player_ids(), public.list_guarded_players() from public, anon;
grant execute on function private.save_team_coaches_impl(uuid, uuid[], uuid[]), public.save_team_coaches(uuid, uuid[], uuid[]), private.list_coaches_impl(), public.list_coaches(),
  public.my_coached_teams(), public.my_editable_players(), private.guarded_player_ids(), public.list_guarded_players() to authenticated;

-- ══ Existing functions, with the team checked ═════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION private.save_squad_impl(team_id uuid, season_id uuid, player_ids uuid[], expected uuid[])
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  tm public.teams;
  wanted uuid[];
  added uuid[];
begin
  perform private.begin_rpc('save_squad');
  if (select auth.uid()) is null then
    perform private.raise_error('NOT_AUTHENTICATED', 'Sign in required.');
  end if;
  perform private.assert_writable('team_management');
  if not private.has_capability('coach') then
    perform private.raise_error('FORBIDDEN', 'Only a coach or admin can change a squad.');
  end if;
  select * into tm from public.teams x where x.id = save_squad_impl.team_id for update;
  if tm.id is null or not exists (select 1 from public.seasons s where s.id = save_squad_impl.season_id) then
    perform private.raise_error('NOT_FOUND', 'That team or season no longer exists.');
  end if;
  if not private.coaches_team(tm.id) then
    perform private.raise_error('NOT_YOUR_TEAM', 'You do not coach this team.');
  end if;
  wanted := array(select distinct x from unnest(player_ids) x);
  if cardinality(wanted) > 200 then
    perform private.raise_error('INVALID_INPUT', 'A squad can have at most 200 players.');
  end if;
  if (select count(*) from public.players p
       where p.id = any (wanted) and p.archived_at is null and (tm.category = 'senior' or p.is_junior)) <> cardinality(wanted) then
    perform private.raise_error('INVALID_INPUT', 'A player is not eligible for this team.');
  end if;
  delete from public.team_players tp
   where tp.team_id = tm.id and tp.season_id = save_squad_impl.season_id and tp.player_id <> all (wanted)
     and (expected is null or tp.player_id = any (expected));
  with new_rows as (
    insert into public.team_players (team_id, season_id, player_id)
    select tm.id, save_squad_impl.season_id, x from unnest(wanted) x
     where expected is null or x <> all (expected) on conflict do nothing
    returning team_players.player_id)
  select array_agg(n.player_id) into added from new_rows n;
  perform private.notify_squad_additions(tm.id, save_squad_impl.season_id, added);
  return (select count(*) from public.team_players tp where tp.team_id = tm.id and tp.season_id = save_squad_impl.season_id);
end;
$function$;

CREATE OR REPLACE FUNCTION private.save_selection_impl(match_id uuid, picks jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  if not private.coaches_team(m.team_id) then
    perform private.raise_error('NOT_YOUR_TEAM', 'You do not coach this team.');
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
    if not found or not pl.is_active or pl.archived_at is not null or (cat = 'junior' and not pl.is_junior) then
      perform private.raise_error('INVALID_INPUT', 'A picked player is not eligible for this team.');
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
$function$;

CREATE OR REPLACE FUNCTION private.announce_selection_impl(match_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  uid uuid := (select auth.uid());
  m public.matches;
  r record;
  n int := 0;
begin
  perform private.begin_rpc('announce_selection');
  if uid is null then
    perform private.raise_error('NOT_AUTHENTICATED', 'Sign in required.');
  end if;
  if not (select private.has_capability('coach')) then
    perform private.raise_error('FORBIDDEN', 'Only coaches can announce selections.');
  end if;
  perform private.assert_writable('team_management');
  select * into m from public.matches x where x.id = announce_selection_impl.match_id for update;
  if not found then
    perform private.raise_error('NOT_FOUND', 'Match not found.');
  end if;
  if not private.coaches_team(m.team_id) then
    perform private.raise_error('NOT_YOUR_TEAM', 'You do not coach this team.');
  end if;
  if m.status <> 'upcoming' then
    perform private.raise_error('MATCH_STARTED', 'This match has already started.');
  end if;
  -- Only rows not yet announced are processed, so a repeat call notifies nobody twice. The idempotency key
  -- carries the announcement version (announced_at, microseconds; clock_timestamp so a re-announcement in the
  -- same transaction is still distinct): a withdrawn player re-picked and re-announced is notified again.
  -- notify_player appends ':<user_id>' per recipient (player and guardians).
  for r in
    update public.selections s set announced_at = clock_timestamp()
     where s.match_id = m.id and s.announced_at is null and s.status in ('selected','confirmed')
    returning s.player_id, s.announced_at
  loop
    n := n + 1;
    perform private.notify_player(r.player_id, 'selection_announced', 'You have been selected',
      'You have been selected for an upcoming match. Please confirm or withdraw.',
      jsonb_build_object('match_id', m.id, 'player_id', r.player_id),
      'selection_announced:' || m.id || ':' || r.player_id || ':'
        || (extract(epoch from r.announced_at) * 1000000)::bigint);
  end loop;
  return n;
end;
$function$;

CREATE OR REPLACE FUNCTION private.abandon_match_impl(match_id uuid, reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  -- A scorer may abandon any match; a coach only their own team's.
  if not private.has_capability('scorer') and not private.coaches_team(m.team_id) then
    perform private.raise_error('NOT_YOUR_TEAM', 'You do not coach this team.');
  end if;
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
$function$;

CREATE OR REPLACE FUNCTION private.merge_teams_impl(from_team_id uuid, into_team_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  insert into public.team_players (team_id, season_id, player_id)
  select b.id, tp.season_id, tp.player_id from public.team_players tp where tp.team_id = a.id on conflict do nothing;
  insert into public.team_staff (team_id, user_id)
  select b.id, ts.user_id from public.team_staff ts where ts.team_id = a.id on conflict do nothing;
  update public.availability_windows w
     set team_ids = array(select distinct x from unnest(array_replace(w.team_ids, a.id, b.id)) x)
   where a.id = any (w.team_ids);
  update public.matches m set team_id = b.id where m.team_id = a.id;
  get diagnostics moved = row_count;
  delete from public.teams tm where tm.id = a.id;
  return moved;
end;
$function$;

CREATE OR REPLACE FUNCTION private.bootstrap_apply(settings jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  patch jsonb := coalesce(settings, '{}'::jsonb);
  ent jsonb;
  merged public.club_settings;
  merged_ent public.club_entitlements;
begin
  if jsonb_typeof(patch) <> 'object' then
    perform private.raise_error('INVALID_INPUT', 'settings must be a JSON object.');
  end if;
  -- Optional "entitlements": {plan, features, billing_status, trial_ends_at, grace_ends_at} for the operator row.
  ent := patch -> 'entitlements';
  patch := patch - 'entitlements';
  perform private.bootstrap_validate('public.club_settings'::regclass, patch, 'settings');
  if ent is not null then
    perform private.bootstrap_validate('public.club_entitlements'::regclass, ent, 'entitlements');
    if ent ? 'features' and exists (select 1 from jsonb_each(ent -> 'features') f where jsonb_typeof(f.value) <> 'boolean') then
      perform private.raise_error('INVALID_INPUT', 'entitlements.features values must be JSON booleans.');
    end if;
  end if;
  begin
    merged := jsonb_populate_record(null::public.club_settings,
      (select to_jsonb(s) from public.club_settings s) || patch);
    update public.club_settings set
      name = merged.name, short_name = merged.short_name,
      primary_colour = merged.primary_colour, secondary_colour = merged.secondary_colour,
      logo_url = merged.logo_url, favicon_url = merged.favicon_url,
      contact_email = merged.contact_email, timezone = merged.timezone, currency = merged.currency,
      bank_name = merged.bank_name, bank_account_name = merged.bank_account_name,
      bank_account_number = merged.bank_account_number, bank_branch_code = merged.bank_branch_code,
      order_ref_prefix = merged.order_ref_prefix, default_scoring_mode = merged.default_scoring_mode,
      junior_display = merged.junior_display, default_xi_size = merged.default_xi_size,
      require_admin_mfa = merged.require_admin_mfa,
      require_membership_for_selection = merged.require_membership_for_selection,
      audit_retention_years = merged.audit_retention_years,
      address = merged.address, social_links = merged.social_links,
      age_bands = merged.age_bands, age_cutoff_month = merged.age_cutoff_month, age_cutoff_day = merged.age_cutoff_day,
      require_safeguarding_for_junior_coaching = merged.require_safeguarding_for_junior_coaching,
      safeguarding_required_types = merged.safeguarding_required_types,
      limit_coaches_to_teams = merged.limit_coaches_to_teams;
    if ent is not null then
      merged_ent := jsonb_populate_record(null::public.club_entitlements,
        (select to_jsonb(e) from public.club_entitlements e) || ent);
      update public.club_entitlements set
        plan = merged_ent.plan, features = merged_ent.features, billing_status = merged_ent.billing_status,
        trial_ends_at = merged_ent.trial_ends_at, grace_ends_at = merged_ent.grace_ends_at;
    end if;
  exception when data_exception or integrity_constraint_violation then
    perform private.raise_error('INVALID_INPUT', 'Invalid bootstrap settings: ' || sqlerrm);
  end;
end;
$function$;

CREATE OR REPLACE FUNCTION private.export_my_data_impl()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  uid uuid := (select auth.uid());
  em text;
  pids uuid[];
begin
  perform private.begin_rpc('export_my_data');
  if uid is null then
    perform private.raise_error('NOT_AUTHENTICATED', 'Sign in required.');
  end if;
  perform private.check_rate_limit('export_my_data', 10, interval '1 hour');
  select u.email into em from auth.users u where u.id = uid;
  -- Your own profile (linked or archived) plus the dependants you are a guardian of.
  select array_agg(distinct x.id) into pids from (
    select p.id from public.players p where p.user_id = uid
    union
    select g.player_id from public.player_guardians g where g.guardian_user_id = uid
  ) x(id);
  pids := coalesce(pids, '{}');

  return jsonb_build_object(
    'exported_at', now(),
    'club', (select s.name from public.club_settings s limit 1),
    'account', (select jsonb_build_object('id', u.id, 'email', u.email, 'created_at', u.created_at,
                                          'last_sign_in_at', u.last_sign_in_at,
                                          'privacy_notice_version', u.raw_user_meta_data ->> 'privacy_notice_version')
                  from auth.users u where u.id = uid),
    'capabilities', coalesce((select jsonb_agg(r.role order by r.role) from public.user_roles r where r.user_id = uid), '[]'),
    'coached_teams', coalesce((select jsonb_agg(tm.name order by tm.name) from public.team_staff ts join public.teams tm on tm.id = ts.team_id
                                where ts.user_id = uid), '[]'),
    'notification_settings', (select to_jsonb(n) - 'user_id' from public.notification_settings n where n.user_id = uid),
    'players', coalesce((select jsonb_agg(to_jsonb(p) order by p.created_at) from public.players p where p.id = any (pids)), '[]'),
    'player_private', coalesce((select jsonb_agg(to_jsonb(pp)) from public.player_private pp where pp.player_id = any (pids)), '[]'),
    'guardians', coalesce((select jsonb_agg(jsonb_build_object('player_id', g.player_id, 'relationship', g.relationship,
                                                               'is_you', g.guardian_user_id = uid, 'created_at', g.created_at))
                             from public.player_guardians g where g.player_id = any (pids)), '[]'),
    'consents', coalesce((select jsonb_agg(to_jsonb(c) order by c.given_at) from public.consents c
                           where c.subject_player_id = any (pids) or c.given_by_user_id = uid), '[]'),
    'availability', coalesce((select jsonb_agg(to_jsonb(a) order by a.submitted_at) from public.player_availability a
                               where a.player_id = any (pids)), '[]'),
    'squads', coalesce((select jsonb_agg(jsonb_build_object('player_id', tp.player_id, 'team', tm.name, 'season', s.name) order by s.start_date, tm.name)
                          from public.team_players tp join public.teams tm on tm.id = tp.team_id join public.seasons s on s.id = tp.season_id
                         where tp.player_id = any (pids)), '[]'),
    'selections', coalesce((select jsonb_agg(to_jsonb(s) order by s.match_id) from public.selections s
                             where s.player_id = any (pids)), '[]'),
    'memberships', coalesce((select jsonb_agg(to_jsonb(m) order by m.created_at) from public.memberships m
                              where m.user_id = uid or m.player_id = any (pids)), '[]'),
    'orders', coalesce((select jsonb_agg((to_jsonb(o) - 'guest_token_hash')
                                         || jsonb_build_object('items', (select coalesce(jsonb_agg(to_jsonb(i)), '[]')
                                                                           from public.order_items i where i.order_id = o.id))
                                         order by o.created_at)
                          from public.orders o
                         where o.user_id = uid or o.player_id = any (pids)
                            or (em is not null and lower(o.customer_email) = lower(em))), '[]'),
    'claims', coalesce((select jsonb_agg(to_jsonb(c) order by c.created_at) from public.player_claims c where c.user_id = uid), '[]'),
    'enquiries', coalesce((select jsonb_agg(to_jsonb(e) - 'handled_by' order by e.created_at) from public.enquiries e
                            where em is not null and lower(e.email) = lower(em)), '[]'),
    'notifications', coalesce((select jsonb_agg(to_jsonb(n) - 'user_id' order by n.created_at) from public.notifications n
                                where n.user_id = uid), '[]'),
    'photo_tags', coalesce((select jsonb_agg(jsonb_build_object('player_id', t.player_id, 'photo_id', t.photo_id,
                                                                 'album', a.title, 'album_date', a.event_date,
                                                                 'caption', ph.caption, 'published', ph.is_published and a.is_published)
                                             order by a.event_date, ph.sort_order)
                              from public.gallery_photo_players t
                              join public.gallery_photos ph on ph.id = t.photo_id
                              join public.gallery_albums a on a.id = ph.album_id
                             where t.player_id = any (pids)), '[]'),
    'safeguarding_checks', coalesce((select jsonb_agg((to_jsonb(c) - 'subject_user_id' - 'verified_by') order by c.issued_on, c.check_type)
                                      from public.safeguarding_checks c where c.subject_user_id = uid), '[]')
  );
end;
$function$;

-- Reliability is counted from answers: a coach who may read only some of a player's answers gets no half-counted figure.
create or replace view public.player_reliability with (security_invoker = true) as
 WITH answers AS (
         SELECT ma.player_id,
            aw.season_id,
            ma.status
           FROM (public.match_availability ma
             JOIN public.availability_windows aw ON ((aw.id = ma.window_id)))
        UNION ALL
         SELECT pa.player_id,
            aw.season_id,
            pa.status
           FROM (public.player_availability pa
             JOIN public.availability_windows aw ON ((aw.id = pa.window_id)))
          WHERE ((pa.match_id IS NULL) AND (NOT (EXISTS ( SELECT 1
                   FROM public.matches m
                  WHERE (m.availability_window_id = pa.window_id)))))
        ), window_totals AS (
         SELECT a.player_id,
            a.season_id,
            count(*) AS total_windows,
            count(*) FILTER (WHERE (a.status = 'available'::text)) AS available_count,
            count(*) FILTER (WHERE (a.status = 'unavailable'::text)) AS unavailable_count,
            count(*) FILTER (WHERE (a.status = 'tentative'::text)) AS tentative_count
           FROM answers a
          GROUP BY a.player_id, a.season_id
        ), selection_totals AS (
         SELECT s.player_id,
            m.season_id,
            count(*) AS times_selected,
            count(*) FILTER (WHERE (s.status = 'withdrawn'::text)) AS times_withdrawn,
            count(*) FILTER (WHERE (s.status = 'did_not_play'::text)) AS times_did_not_play
           FROM (public.selections s
             JOIN public.matches m ON ((m.id = s.match_id)))
          WHERE ((s.announced_at IS NOT NULL) AND (s.withdrawal_kind IS DISTINCT FROM 'coach'::text) AND (NOT ((s.status = 'did_not_play'::text) AND (s.confirmed_at IS NULL))))
          GROUP BY s.player_id, m.season_id
        ), pairs AS (
         SELECT wt.player_id,
            wt.season_id
           FROM window_totals wt
        UNION
         SELECT p_1.id,
            aw.season_id
           FROM (public.players p_1
             CROSS JOIN ( SELECT DISTINCT w_1.season_id
                   FROM public.availability_windows w_1) aw)
          WHERE ((p_1.archived_at IS NULL) AND p_1.is_active AND (( SELECT private.coaches_all()) OR (p_1.id IN ( SELECT private.coached_player_ids())) OR ( SELECT private.has_capability('admin'::public.capability) AS has_capability) OR (p_1.id IN ( SELECT private.guardian_player_ids() AS guardian_player_ids))))
        )
 SELECT p.id AS player_id,
    ((p.first_name || ' '::text) || p.last_name) AS player_name,
    t.season_id,
    COALESCE(w.total_windows, (0)::bigint) AS total_windows,
    COALESCE(w.available_count, (0)::bigint) AS available_count,
    COALESCE(w.unavailable_count, (0)::bigint) AS unavailable_count,
    COALESCE(w.tentative_count, (0)::bigint) AS tentative_count,
    round((((w.available_count)::numeric / (NULLIF(w.total_windows, 0))::numeric) * (100)::numeric), 1) AS availability_rate,
    COALESCE(st.times_selected, (0)::bigint) AS times_selected,
    COALESCE(st.times_withdrawn, (0)::bigint) AS times_withdrawn,
    COALESCE(st.times_did_not_play, (0)::bigint) AS times_did_not_play,
    round((((((COALESCE(st.times_selected, (0)::bigint) - COALESCE(st.times_withdrawn, (0)::bigint)) - COALESCE(st.times_did_not_play, (0)::bigint)))::numeric / (NULLIF(COALESCE(st.times_selected, (0)::bigint), 0))::numeric) * (100)::numeric), 1) AS commitment_rate
   FROM (((pairs t
     JOIN public.players p ON ((p.id = t.player_id)))
     LEFT JOIN window_totals w ON (((w.player_id = t.player_id) AND (w.season_id = t.season_id))))
     LEFT JOIN selection_totals st ON (((st.player_id = t.player_id) AND (st.season_id = t.season_id))))
  WHERE ((SELECT private.coaches_all()) OR (SELECT private.has_capability('admin'))
         OR p.id IN (SELECT private.coached_player_ids()) OR p.id IN (SELECT private.guardian_player_ids()));
