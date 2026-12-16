-- News & gallery and team management become modules (roadmap 1.3). Scoring depends on neither.

create or replace function private.known_features()
returns text[]
language sql
immutable
set search_path = ''
as $$ select array['professional_scoring', 'analytics', 'shop', 'memberships', 'juniors', 'team_management', 'media'] $$;

-- Every existing client has both today.
select set_config('app.source', 'migration:media_team_modules', true);
update public.club_entitlements set features = features || '{"team_management": true, "media": true}'::jsonb;

-- ══ Team management: availability and selection ════════════════════════════════════════════════════
alter policy availability_windows_insert on public.availability_windows
  with check ((select private.has_capability('coach')) and (select private.club_writable()) and (select private.feature_enabled('team_management')));
alter policy availability_windows_update on public.availability_windows
  using ((select private.has_capability('coach')) and (select private.club_writable()) and (select private.feature_enabled('team_management')))
  with check ((select private.has_capability('coach')) and (select private.club_writable()) and (select private.feature_enabled('team_management')));
alter policy availability_windows_delete on public.availability_windows
  using ((select private.has_capability('admin')) and (select private.club_writable()) and (select private.feature_enabled('team_management')));
alter policy player_availability_insert on public.player_availability
  with check ((select private.club_writable()) and (select private.feature_enabled('team_management'))
    and ((select private.has_capability('admin'))
         or (player_id in (select private.actable_player_ids())
             and exists (select 1 from public.availability_windows w where w.id = window_id and w.deadline > now()))));
alter policy player_availability_update on public.player_availability
  using ((select private.club_writable()) and (select private.feature_enabled('team_management'))
    and ((select private.has_capability('admin'))
         or (player_id in (select private.actable_player_ids())
             and exists (select 1 from public.availability_windows w where w.id = window_id and w.deadline > now()))))
  with check ((select private.club_writable()) and (select private.feature_enabled('team_management'))
    and ((select private.has_capability('admin'))
         or (player_id in (select private.actable_player_ids())
             and exists (select 1 from public.availability_windows w where w.id = window_id and w.deadline > now()))));

create or replace function private.record_availability(p_window_id uuid, p_player_id uuid, p_match_id uuid, p_status text, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  w public.availability_windows;
begin
  if uid is null then
    perform private.raise_error('NOT_AUTHENTICATED', 'Sign in required.');
  end if;
  perform private.assert_writable('team_management');
  if p_status is null or p_status not in ('available','unavailable','tentative') or length(coalesce(p_note, '')) > 500 then
    perform private.raise_error('INVALID_INPUT', 'Invalid availability response.');
  end if;
  if p_player_id is null or p_player_id not in (select private.actable_player_ids()) then
    perform private.raise_error('FORBIDDEN', 'You cannot respond for this player.');
  end if;
  select * into w from public.availability_windows x where x.id = p_window_id;
  if not found then
    perform private.raise_error('NOT_FOUND', 'Availability window not found.');
  end if;
  if w.deadline <= now() then
    perform private.raise_error('DEADLINE_PASSED', 'The deadline for this window has passed.');
  end if;
  if p_match_id is null then
    -- Whole-window answer: it replaces any per-match answers this player gave in the window.
    delete from public.player_availability a
     where a.window_id = w.id and a.player_id = p_player_id and a.match_id is not null;
    insert into public.player_availability as a (window_id, player_id, match_id, status, note, submitted_by)
    values (w.id, p_player_id, null, p_status, nullif(btrim(p_note), ''), uid)
    on conflict (window_id, player_id) where match_id is null do update
      set status = excluded.status, note = excluded.note, submitted_by = uid, submitted_at = now();
  else
    if not exists (select 1 from public.matches m where m.id = p_match_id and m.availability_window_id = w.id) then
      perform private.raise_error('NOT_FOUND', 'That match is not part of this availability window.');
    end if;
    insert into public.player_availability as a (window_id, player_id, match_id, status, note, submitted_by)
    values (w.id, p_player_id, p_match_id, p_status, nullif(btrim(p_note), ''), uid)
    on conflict (match_id, player_id) where match_id is not null do update
      set status = excluded.status, note = excluded.note, submitted_by = uid, submitted_at = now();
  end if;
end;
$$;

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
  select c.category into cat from public.competitions c where c.id = m.competition_id;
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
    if not found or not pl.is_active or pl.archived_at is not null or pl.is_junior <> (cat = 'junior') then
      perform private.raise_error('INVALID_INPUT', 'A picked player is not eligible for this competition.');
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

create or replace function private.announce_selection_impl(match_id uuid)
returns int
language plpgsql
security definer
set search_path = ''
as $$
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
$$;

create or replace function private.respond_selection(rpc text, match_id uuid, player_id uuid, reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  m public.matches;
  s public.selections;
begin
  perform private.begin_rpc(rpc);
  if uid is null then
    perform private.raise_error('NOT_AUTHENTICATED', 'Sign in required.');
  end if;
  perform private.assert_writable('team_management');
  if player_id is null or player_id not in (select private.actable_player_ids()) then
    perform private.raise_error('FORBIDDEN', 'You cannot respond for this player.');
  end if;
  if rpc = 'withdraw_selection' and length(coalesce(reason, '')) > 500 then
    perform private.raise_error('INVALID_INPUT', 'Reason too long.');
  end if;
  -- FOR SHARE: start_match / complete / abandon lock the match row FOR UPDATE, so a response cannot commit after a
  -- concurrent start_match has moved the match on (lock order: match row first, then the selection row).
  select * into m from public.matches x where x.id = respond_selection.match_id for share;
  if not found then
    perform private.raise_error('NOT_FOUND', 'Match not found.');
  end if;
  if m.status <> 'upcoming' then
    perform private.raise_error('MATCH_STARTED', 'This match has already started.');
  end if;
  select * into s from public.selections x
   where x.match_id = m.id and x.player_id = respond_selection.player_id and x.announced_at is not null
   for update;
  if not found then
    perform private.raise_error('NOT_FOUND', 'No announced selection for this player.');
  end if;
  if rpc = 'confirm_selection' then
    if s.status <> 'selected' then
      perform private.raise_error('INVALID_TRANSITION', 'Only a selected player can confirm.');
    end if;
    update public.selections x set status = 'confirmed', confirmed_at = now(), confirmed_by = uid
     where x.match_id = s.match_id and x.player_id = s.player_id;
  else
    if s.status not in ('selected','confirmed') then
      perform private.raise_error('INVALID_TRANSITION', 'This selection cannot be withdrawn.');
    end if;
    update public.selections x
       set status = 'withdrawn', withdrawn_at = now(), withdrawn_reason = nullif(btrim(reason), ''),
           withdrawal_kind = 'player', withdrawn_by = uid
     where x.match_id = s.match_id and x.player_id = s.player_id;
  end if;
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
      join public.players p on p.is_active and p.archived_at is null
      cross join lateral private.player_recipient_users(p.id) ru(u)
     where w.deadline > now() and w.deadline <= now() + interval '24 hours'
       and not exists (select 1 from public.player_availability a
                        where a.window_id = w.id and a.player_id = p.id and a.match_id is null)
       and (not exists (select 1 from public.matches m where m.availability_window_id = w.id and m.status = 'upcoming')
            or exists (select 1 from public.matches m
                        where m.availability_window_id = w.id and m.status = 'upcoming'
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

-- ══ Media: news and gallery ════════════════════════════════════════════════════════════════════════
alter policy articles_insert on public.articles
  with check ((select private.has_capability('admin')) and (select private.club_writable()) and (select private.feature_enabled('media')));
alter policy articles_update on public.articles
  using ((select private.has_capability('admin')) and (select private.club_writable()) and (select private.feature_enabled('media')))
  with check ((select private.has_capability('admin')) and (select private.club_writable()) and (select private.feature_enabled('media')));
alter policy articles_delete on public.articles
  using ((select private.has_capability('admin')) and (select private.club_writable()) and (select private.feature_enabled('media')));

-- The one visibility rule also decides whether the files themselves are served.
create or replace function private.gallery_photo_visible(pid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.feature_enabled('media')
     and exists (select 1 from public.gallery_photos p join public.gallery_albums a on a.id = p.album_id
                  where p.id = pid and p.is_published and a.is_published)
     and not exists (select 1 from public.gallery_photo_players t
                      where t.photo_id = pid and not private.gallery_player_cleared(t.player_id));
$$;

create or replace function private.gallery_guard()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    perform private.raise_error('NOT_AUTHENTICATED', 'Sign in required.');
  end if;
  perform private.assert_writable('media');
  if not private.has_capability('coach') then
    perform private.raise_error('FORBIDDEN', 'Only a coach or admin can manage the gallery.');
  end if;
end;
$$;
