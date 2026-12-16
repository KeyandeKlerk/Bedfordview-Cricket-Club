-- Squads per team and season, juniors playing up, and availability asked of chosen teams (roadmap 2.2).

-- ══ Squads ════════════════════════════════════════════════════════════════════════════════════════
-- Who usually plays for a team. It orders the selection list and decides who a request for availability goes to; it never
-- limits who can be picked.
create table public.team_players (
  team_id uuid not null references public.teams(id) on delete cascade,
  season_id uuid not null references public.seasons(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (team_id, season_id, player_id)
);
create index team_players_player_id_idx on public.team_players (player_id);
create index team_players_season_id_idx on public.team_players (season_id);
alter table public.team_players enable row level security;
create policy team_players_select on public.team_players for select to authenticated
  using ((select private.has_capability('coach')) or player_id in (select private.guardian_player_ids()));
grant select on public.team_players to authenticated;
grant select, insert, update, delete on public.team_players to service_role;
select private.attach_audit('public.team_players');

-- `expected` is the squad the caller was looking at: only the difference is applied, so two coaches do not undo each
-- other. Without it the list replaces the squad.
create function private.save_squad_impl(team_id uuid, season_id uuid, player_ids uuid[], expected uuid[])
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  tm public.teams;
  wanted uuid[];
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
  insert into public.team_players (team_id, season_id, player_id)
  select tm.id, save_squad_impl.season_id, x from unnest(wanted) x
   where expected is null or x <> all (expected) on conflict do nothing;
  return (select count(*) from public.team_players tp where tp.team_id = tm.id and tp.season_id = save_squad_impl.season_id);
end;
$$;
create function public.save_squad(team_id uuid, season_id uuid, player_ids uuid[], expected uuid[] default null)
returns int language sql security invoker set search_path = ''
as $$ select private.save_squad_impl(team_id, season_id, player_ids, expected); $$;
revoke all on function private.save_squad_impl(uuid, uuid, uuid[], uuid[]), public.save_squad(uuid, uuid, uuid[], uuid[]) from public, anon;
grant execute on function private.save_squad_impl(uuid, uuid, uuid[], uuid[]), public.save_squad(uuid, uuid, uuid[], uuid[]) to authenticated;

-- ══ Who a request for availability goes to ════════════════════════════════════════════════════════
alter table public.availability_windows add column team_ids uuid[];
comment on column public.availability_windows.team_ids is
  'Null = every active player. Otherwise the squads of these teams in the window''s season, read when needed, so a player added later is asked too. Empty (its teams were deleted) = nobody.';
grant insert (team_ids) on public.availability_windows to authenticated;

create function private.availability_windows_teams_valid()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.team_ids is not null then
    new.team_ids := array(select distinct x from unnest(new.team_ids) x);
    if cardinality(new.team_ids) = 0
       or (select count(*) from public.teams tm where tm.id = any (new.team_ids)) <> cardinality(new.team_ids) then
      perform private.raise_error('INVALID_INPUT', 'Choose at least one of the club''s teams.');
    end if;
  end if;
  return new;
end;
$$;
create trigger availability_windows_teams_valid before insert on public.availability_windows
  for each row execute function private.availability_windows_teams_valid();

create function private.teams_leave_windows()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.availability_windows w set team_ids = array_remove(w.team_ids, old.id) where old.id = any (w.team_ids);
  return null;
end;
$$;
create trigger teams_leave_windows after delete on public.teams
  for each row execute function private.teams_leave_windows();

create function private.window_asks(window_id uuid)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.id
    from public.availability_windows w
    join public.players p on p.is_active and p.archived_at is null
   where w.id = window_asks.window_id
     and (w.team_ids is null
          or exists (select 1 from public.team_players tp join public.teams tm on tm.id = tp.team_id and (tm.category = 'senior' or p.is_junior)
                      where tp.player_id = p.id and tp.season_id = w.season_id and tp.team_id = any (w.team_ids)));
$$;

-- Whether a match of a window is one this (asked) player answers for: their own team's, or a team's that was not asked.
-- Mirrored by askedMatches in lib/availability-asked.ts.
create function private.match_asks(match_id uuid, player_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select w.team_ids is null or m.team_id <> all (w.team_ids)
         or exists (select 1 from public.team_players tp
                     where tp.player_id = match_asks.player_id and tp.season_id = w.season_id and tp.team_id = m.team_id)
    from public.matches m join public.availability_windows w on w.id = m.availability_window_id
   where m.id = match_asks.match_id;
$$;

-- The same rule for the screens, under the reader's own access: staff see everyone, a member only those they may act for.
create view public.window_asked_players with (security_invoker = true) as
select w.id as window_id, p.id as player_id
  from public.availability_windows w
  join public.players p on p.is_active and p.archived_at is null
 where w.team_ids is null
    or exists (select 1 from public.team_players tp join public.teams tm on tm.id = tp.team_id and (tm.category = 'senior' or p.is_junior)
                where tp.player_id = p.id and tp.season_id = w.season_id and tp.team_id = any (w.team_ids));
revoke all on public.window_asked_players from anon;
grant select on public.window_asked_players to authenticated, service_role;

create or replace function private.notify_window_created()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid;
begin
  for uid in
    select distinct r.u
      from private.window_asks(new.id) p(id), lateral private.player_recipient_users(p.id) r(u)
  loop
    perform private.notify(uid, 'availability_window', 'Availability requested: ' || new.title,
      'Please mark your availability before the deadline.',
      jsonb_build_object('window_id', new.id, 'deadline', new.deadline),
      'availability_window:' || new.id || ':' || uid);
  end loop;
  return null;
end;
$$;

create or replace function private.send_availability_reminders()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
begin
  if not private.feature_enabled('team_management') then
    return;
  end if;
  for r in
    select distinct w.id as window_id, w.title, w.deadline, ru.u as uid
      from public.availability_windows w
      join lateral private.window_asks(w.id) p(id) on true
      cross join lateral private.player_recipient_users(p.id) ru(u)
     where w.deadline > now() and w.deadline <= now() + interval '24 hours'
       and not exists (select 1 from public.player_availability a
                        where a.window_id = w.id and a.player_id = p.id and a.match_id is null)
       and (not exists (select 1 from public.matches m where m.availability_window_id = w.id and m.status = 'upcoming' and private.match_asks(m.id, p.id))
            or exists (select 1 from public.matches m
                        where m.availability_window_id = w.id and m.status = 'upcoming' and private.match_asks(m.id, p.id)
                          and not exists (select 1 from public.player_availability a
                                           where a.window_id = w.id and a.player_id = p.id and a.match_id = m.id)))
  loop
    perform private.notify(r.uid, 'availability_reminder', 'Availability reminder: ' || r.title,
      'The deadline is within 24 hours.',
      jsonb_build_object('window_id', r.window_id, 'deadline', r.deadline),
      'availability_reminder:' || r.window_id || ':' || r.uid);
  end loop;
end;
$$;

-- ══ Selection: adults never play for a junior team; juniors may play up ═══════════════════════════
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
$$;

-- ══ A merge takes the squad and open requests along ═══════════════════════════════════════════════
create or replace function private.merge_teams_impl(from_team_id uuid, into_team_id uuid)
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
  insert into public.team_players (team_id, season_id, player_id)
  select b.id, tp.season_id, tp.player_id from public.team_players tp where tp.team_id = a.id on conflict do nothing;
  update public.availability_windows w
     set team_ids = array(select distinct x from unnest(array_replace(w.team_ids, a.id, b.id)) x)
   where a.id = any (w.team_ids);
  update public.matches m set team_id = b.id where m.team_id = a.id;
  get diagnostics moved = row_count;
  delete from public.teams tm where tm.id = a.id;
  return moved;
end;
$$;

-- ══ Personal data ═════════════════════════════════════════════════════════════════════════════════
create or replace function private.export_my_data_impl()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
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
$$;

create or replace function private.prepare_my_erasure_impl()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  pid uuid;
  em text;
begin
  perform private.begin_rpc('prepare_my_erasure');
  if uid is null then
    perform private.raise_error('NOT_AUTHENTICATED', 'Sign in required.');
  end if;
  if exists (select 1 from public.user_roles r where r.user_id = uid and r.role = 'admin')
     and (select count(*) from public.user_roles r where r.role = 'admin') = 1 then
    perform private.raise_error('LAST_ADMIN', 'You are the only admin: make someone else an admin first.');
  end if;
  select u.email into em from auth.users u where u.id = uid;
  select p.id into pid from public.players p where p.user_id = uid;
  if pid is not null then
    update public.player_private pp
       set email = null, phone = null, date_of_birth = null, emergency_contact_name = null,
           emergency_contact_phone = null, medical_notes = null
     where pp.player_id = pid;
    update public.players p set is_active = false, archived_at = coalesce(p.archived_at, now()) where p.id = pid;
    -- Gallery: photos of this person come down (staff re-review them) and the tags are removed.
    update public.gallery_photos g set is_published = false
     where g.is_published and g.id in (select t.photo_id from public.gallery_photo_players t where t.player_id = pid);
    delete from public.gallery_photo_players t where t.player_id = pid;
    delete from public.team_players tp where tp.player_id = pid;
  end if;
  -- Safeguarding checks recorded about this account are personal data: removed with it.
  delete from public.safeguarding_checks c where c.subject_user_id = uid;
  update public.consents c set withdrawn_at = now() where c.given_by_user_id = uid and c.withdrawn_at is null;
  return jsonb_build_object('user_id', uid, 'player_id', pid, 'email', em);
end;
$$;
