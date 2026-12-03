-- Availability & selection: windows, player responses, selections, reliability view, notifications, cron.
-- Fixes past holes: responses cannot move between windows, submitted_by is forced to the caller, and a
-- player who was withdrawn cannot re-select themselves (only the coach can re-pick, via save_selection).

-- ══ availability_windows ═══════════════════════════════════════════════════════════════════════════
create table public.availability_windows (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons(id) on delete restrict,
  title text not null check (btrim(title) <> ''),
  starts_on date not null,
  ends_on date not null,
  deadline timestamptz not null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_on >= starts_on)
);
create index availability_windows_season_id_idx on public.availability_windows (season_id);
create index availability_windows_created_by_idx on public.availability_windows (created_by);
create index availability_windows_deadline_idx on public.availability_windows (deadline);
create trigger availability_windows_created_by before insert on public.availability_windows
  for each row execute function private.set_created_by();
create trigger availability_windows_updated_at before update on public.availability_windows
  for each row execute function private.set_updated_at();
alter table public.availability_windows enable row level security;

grant select on public.availability_windows to anon, authenticated;
grant insert (season_id, title, starts_on, ends_on, deadline) on public.availability_windows to authenticated;
grant update (title, starts_on, ends_on, deadline) on public.availability_windows to authenticated;
grant delete on public.availability_windows to authenticated;
grant select, insert, update, delete on public.availability_windows to service_role;
create policy availability_windows_select on public.availability_windows for select to anon, authenticated using (true);
create policy availability_windows_insert on public.availability_windows for insert to authenticated
  with check ((select private.has_capability('coach')) and (select private.club_writable()));
create policy availability_windows_update on public.availability_windows for update to authenticated
  using ((select private.has_capability('coach')) and (select private.club_writable()))
  with check ((select private.has_capability('coach')) and (select private.club_writable()));
create policy availability_windows_delete on public.availability_windows for delete to authenticated
  using ((select private.has_capability('admin')) and (select private.club_writable()));

-- matches link to the window their availability was polled in (coach/admin set it while upcoming).
alter table public.matches
  add column availability_window_id uuid references public.availability_windows(id) on delete set null;
create index matches_availability_window_id_idx on public.matches (availability_window_id);
grant update (availability_window_id) on public.matches to authenticated;

-- ══ player_availability ════════════════════════════════════════════════════════════════════════════
create table public.player_availability (
  window_id uuid not null references public.availability_windows(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  status text not null check (status in ('available','unavailable','tentative')),
  note text check (note is null or length(note) <= 500),
  submitted_by uuid references auth.users(id) on delete set null,
  submitted_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (window_id, player_id)
);
create index player_availability_player_id_idx on public.player_availability (player_id);
create index player_availability_submitted_by_idx on public.player_availability (submitted_by);

-- submitted_by is forced to the caller; window_id / player_id are immutable once inserted.
create function private.player_availability_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and (new.window_id is distinct from old.window_id or new.player_id is distinct from old.player_id) then
    raise exception 'window_id and player_id are immutable' using errcode = '42501';
  end if;
  if (select auth.uid()) is not null then
    new.submitted_by := (select auth.uid());
  elsif tg_op = 'UPDATE' then
    new.submitted_by := old.submitted_by;
  end if;
  if tg_op = 'UPDATE' then
    new.updated_at := now();
  end if;
  return new;
end;
$$;
create trigger player_availability_guard before insert or update on public.player_availability
  for each row execute function private.player_availability_guard();
alter table public.player_availability enable row level security;

grant select on public.player_availability to authenticated;
grant insert (window_id, player_id, status, note) on public.player_availability to authenticated;
grant update (status, note) on public.player_availability to authenticated;
grant select, insert, update, delete on public.player_availability to service_role;
create policy player_availability_select on public.player_availability for select to authenticated
  using (player_id in (select private.guardian_player_ids())
         or (select private.has_capability('coach')) or (select private.has_capability('admin')));
create policy player_availability_insert on public.player_availability for insert to authenticated
  with check ((select private.club_writable())
    and ((select private.has_capability('admin'))
         or (player_id in (select private.actable_player_ids())
             and exists (select 1 from public.availability_windows w where w.id = window_id and w.deadline > now()))));
create policy player_availability_update on public.player_availability for update to authenticated
  using ((select private.club_writable())
    and ((select private.has_capability('admin'))
         or (player_id in (select private.actable_player_ids())
             and exists (select 1 from public.availability_windows w where w.id = window_id and w.deadline > now()))))
  with check ((select private.club_writable())
    and ((select private.has_capability('admin'))
         or (player_id in (select private.actable_player_ids())
             and exists (select 1 from public.availability_windows w where w.id = window_id and w.deadline > now()))));

-- ══ selections ═════════════════════════════════════════════════════════════════════════════════════
create table public.selections (
  match_id uuid not null references public.matches(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  status text not null default 'selected' check (status in ('selected','confirmed','withdrawn','did_not_play')),
  position int check (position is null or position between 1 and 15),
  role text not null default 'player' check (role in ('player','reserve','12th_man')),
  override_reason text check (override_reason is null or btrim(override_reason) <> ''),
  announced_at timestamptz,
  confirmed_at timestamptz,
  confirmed_by uuid references auth.users(id) on delete set null,
  withdrawn_at timestamptz,
  withdrawn_reason text check (withdrawn_reason is null or length(withdrawn_reason) <= 500),
  -- Who ended the selection: the player/guardian (counts against commitment) or the coach (does not).
  withdrawal_kind text check (withdrawal_kind in ('player','coach')),
  withdrawn_by uuid references auth.users(id) on delete set null,
  selected_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (match_id, player_id)
);
create index selections_player_id_idx on public.selections (player_id);
create index selections_selected_by_idx on public.selections (selected_by);
create index selections_confirmed_by_idx on public.selections (confirmed_by);
create index selections_withdrawn_by_idx on public.selections (withdrawn_by);
create trigger selections_updated_at before update on public.selections
  for each row execute function private.set_updated_at();
alter table public.selections enable row level security;

-- No direct writes for authenticated: every change goes through the RPCs below.
grant select on public.selections to authenticated;
grant select, insert, update, delete on public.selections to service_role;
create policy selections_select on public.selections for select to authenticated
  using ((select private.has_capability('admin')) or (select private.has_capability('coach'))
         or (select private.has_capability('scorer')) or (select private.has_capability('shop'))
         or (announced_at is not null and player_id in (select private.guardian_player_ids())));

-- Anonymous read: announced selections only, five columns, hidden juniors dropped. Anon has no privilege on
-- public.selections, so the security_invoker view reads through a definer row function (as public_players).
create function private.public_selections_rows()
returns table (match_id uuid, player_id uuid, status text, "position" int, role text)
language sql
stable
security definer
set search_path = ''
as $$
  select s.match_id, s.player_id, s.status, s."position", s.role
    from public.selections s
    join public.players p on p.id = s.player_id
   where s.announced_at is not null
     and p.archived_at is null
     and not (p.is_junior and (select c.junior_display from public.club_settings c limit 1) = 'hidden');
$$;
create view public.public_selections with (security_invoker = true) as
  select match_id, player_id, status, "position", role from private.public_selections_rows();
grant execute on function private.public_selections_rows() to anon, authenticated, service_role;
grant select on public.public_selections to anon, authenticated, service_role;

-- ══ Membership rule (§7.13) ════════════════════════════════════════════════════════════════════════
-- STUB until Task 12 (memberships) replaces the body.
create function private.has_active_membership(player_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select player_id is not null;
$$;

-- ══ Notification helpers ═══════════════════════════════════════════════════════════════════════════
-- Users to tell about a player: the linked user, plus every linked guardian for juniors.
create function private.player_recipient_users(player_id uuid)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.user_id from public.players p where p.id = player_recipient_users.player_id and p.user_id is not null
  union
  select g.guardian_user_id
    from public.player_guardians g join public.players p on p.id = g.player_id
   where g.player_id = player_recipient_users.player_id and p.is_junior;
$$;

create function private.notify_window_created()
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
      from public.players p, lateral private.player_recipient_users(p.id) r(u)
     where p.is_active and p.archived_at is null
  loop
    perform private.notify(uid, 'availability_window', 'Availability requested: ' || new.title,
      'Please mark your availability before the deadline.',
      jsonb_build_object('window_id', new.id, 'deadline', new.deadline),
      'availability_window:' || new.id || ':' || uid);
  end loop;
  return null;
end;
$$;
create trigger availability_windows_notify after insert on public.availability_windows
  for each row execute function private.notify_window_created();

create function private.send_availability_reminders()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
begin
  for r in
    select distinct w.id as window_id, w.title, w.deadline, ru.u as uid
      from public.availability_windows w
      join public.players p on p.is_active and p.archived_at is null
      cross join lateral private.player_recipient_users(p.id) ru(u)
     where w.deadline > now() and w.deadline <= now() + interval '24 hours'
       and not exists (select 1 from public.player_availability a where a.window_id = w.id and a.player_id = p.id)
  loop
    perform private.notify(r.uid, 'availability_reminder', 'Availability reminder: ' || r.title,
      'The deadline is within 24 hours.',
      jsonb_build_object('window_id', r.window_id, 'deadline', r.deadline),
      'availability_reminder:' || r.window_id || ':' || r.uid);
  end loop;
end;
$$;
select cron.schedule('availability-deadline-reminders', '0 * * * *',
  $$select set_config('app.source', 'cron:availability_deadline_reminders', true); select private.send_availability_reminders();$$);

-- ══ submit_availability ════════════════════════════════════════════════════════════════════════════
create function private.submit_availability_impl(window_id uuid, player_id uuid, status text, note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  w public.availability_windows;
begin
  perform private.begin_rpc('submit_availability');
  if uid is null then
    perform private.raise_error('NOT_AUTHENTICATED', 'Sign in required.');
  end if;
  perform private.assert_writable();
  if status is null or status not in ('available','unavailable','tentative') or length(coalesce(note, '')) > 500 then
    perform private.raise_error('INVALID_INPUT', 'Invalid availability response.');
  end if;
  if player_id is null or player_id not in (select private.actable_player_ids()) then
    perform private.raise_error('FORBIDDEN', 'You cannot respond for this player.');
  end if;
  select * into w from public.availability_windows x where x.id = submit_availability_impl.window_id;
  if not found then
    perform private.raise_error('NOT_FOUND', 'Availability window not found.');
  end if;
  if w.deadline <= now() then
    perform private.raise_error('DEADLINE_PASSED', 'The deadline for this window has passed.');
  end if;
  insert into public.player_availability as a (window_id, player_id, status, note, submitted_by)
  values (w.id, submit_availability_impl.player_id, submit_availability_impl.status, nullif(btrim(note), ''), uid)
  on conflict on constraint player_availability_pkey do update
    set status = excluded.status, note = excluded.note, submitted_by = uid, submitted_at = now();
end;
$$;

-- ══ save_selection ═════════════════════════════════════════════════════════════════════════════════
-- picks: [{player_id, position?, role?, override_reason?}, ...]. Replaces the match's pick list.
create function private.save_selection_impl(match_id uuid, picks jsonb)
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
  perform private.assert_writable();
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
  select s.require_membership_for_selection into require_mem from public.club_settings s limit 1;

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

-- ══ announce_selection ═════════════════════════════════════════════════════════════════════════════
create function private.announce_selection_impl(match_id uuid)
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
  perform private.assert_writable();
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

-- ══ confirm_selection / withdraw_selection ═════════════════════════════════════════════════════════
create function private.respond_selection(rpc text, match_id uuid, player_id uuid, reason text)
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
  perform private.assert_writable();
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

create function private.confirm_selection_impl(match_id uuid, player_id uuid)
returns void language sql security definer set search_path = ''
as $$
  select private.begin_rpc('confirm_selection');
  select private.respond_selection('confirm_selection', match_id, player_id, null);
$$;
create function private.withdraw_selection_impl(match_id uuid, player_id uuid, reason text)
returns void language sql security definer set search_path = ''
as $$
  select private.begin_rpc('withdraw_selection');
  select private.respond_selection('withdraw_selection', match_id, player_id, reason);
$$;

-- ══ Completion hook (replaces the Task 10 stub) ════════════════════════════════════════════════════
create or replace function private.on_match_completed(match_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.selections s
     set status = 'did_not_play'
   where s.match_id = on_match_completed.match_id
     and s.status in ('selected','confirmed')
     and not exists (select 1 from public.match_players mp
                      where mp.match_id = s.match_id and mp.player_id = s.player_id);
$$;

-- ══ Public RPC wrappers ════════════════════════════════════════════════════════════════════════════
create function public.submit_availability(window_id uuid, player_id uuid, status text, note text)
returns void language sql security invoker set search_path = ''
as $$ select private.submit_availability_impl(window_id, player_id, status, note); $$;
create function public.save_selection(match_id uuid, picks jsonb)
returns int language sql security invoker set search_path = ''
as $$ select private.save_selection_impl(match_id, picks); $$;
create function public.announce_selection(match_id uuid)
returns int language sql security invoker set search_path = ''
as $$ select private.announce_selection_impl(match_id); $$;
create function public.confirm_selection(match_id uuid, player_id uuid)
returns void language sql security invoker set search_path = ''
as $$ select private.confirm_selection_impl(match_id, player_id); $$;
create function public.withdraw_selection(match_id uuid, player_id uuid, reason text)
returns void language sql security invoker set search_path = ''
as $$ select private.withdraw_selection_impl(match_id, player_id, reason); $$;

grant execute on function private.submit_availability_impl(uuid, uuid, text, text) to authenticated;
grant execute on function private.save_selection_impl(uuid, jsonb) to authenticated;
grant execute on function private.announce_selection_impl(uuid) to authenticated;
grant execute on function private.confirm_selection_impl(uuid, uuid) to authenticated;
grant execute on function private.withdraw_selection_impl(uuid, uuid, text) to authenticated;
grant execute on function public.submit_availability(uuid, uuid, text, text) to authenticated;
grant execute on function public.save_selection(uuid, jsonb) to authenticated;
grant execute on function public.announce_selection(uuid) to authenticated;
grant execute on function public.confirm_selection(uuid, uuid) to authenticated;
grant execute on function public.withdraw_selection(uuid, uuid, text) to authenticated;

-- ══ player_reliability ═════════════════════════════════════════════════════════════════════════════
-- security_invoker: rows are exactly those the caller may read from player_availability (own, guardian's
-- dependants, coach, admin).
create view public.player_reliability with (security_invoker = true) as
with window_totals as (
  select pa.player_id, aw.season_id,
         count(*) as total_windows,
         count(*) filter (where pa.status = 'available') as available_count,
         count(*) filter (where pa.status = 'unavailable') as unavailable_count,
         count(*) filter (where pa.status = 'tentative') as tentative_count
    from public.player_availability pa
    join public.availability_windows aw on aw.id = pa.window_id
   group by pa.player_id, aw.season_id
),
selection_totals as (
  -- Counted: announced selections, except coach removals (not the player's doing) and did_not_play rows the
  -- player never confirmed (they may not have known; neutral).
  select s.player_id, m.season_id,
         count(*) as times_selected,
         count(*) filter (where s.status = 'withdrawn') as times_withdrawn,
         count(*) filter (where s.status = 'did_not_play') as times_did_not_play
    from public.selections s
    join public.matches m on m.id = s.match_id
   where s.announced_at is not null
     and s.withdrawal_kind is distinct from 'coach'
     and not (s.status = 'did_not_play' and s.confirmed_at is null)
   group by s.player_id, m.season_id
)
select p.id as player_id,
       p.first_name || ' ' || p.last_name as player_name,
       t.season_id,
       t.total_windows, t.available_count, t.unavailable_count, t.tentative_count,
       round(t.available_count::numeric / nullif(t.total_windows, 0) * 100, 1) as availability_rate,
       coalesce(st.times_selected, 0) as times_selected,
       coalesce(st.times_withdrawn, 0) as times_withdrawn,
       coalesce(st.times_did_not_play, 0) as times_did_not_play,
       round((coalesce(st.times_selected, 0) - coalesce(st.times_withdrawn, 0) - coalesce(st.times_did_not_play, 0))::numeric
             / nullif(coalesce(st.times_selected, 0), 0) * 100, 1) as commitment_rate
  from window_totals t
  join public.players p on p.id = t.player_id
  left join selection_totals st on st.player_id = t.player_id and st.season_id = t.season_id;
comment on view public.player_reliability is
  'Per player per season. availability_rate = available / responded windows. commitment_rate = (times_selected - times_withdrawn - times_did_not_play) / times_selected, over announced selections; coach removals (withdrawal_kind = coach) are excluded entirely, and did_not_play counts only if the player had confirmed.';
grant select on public.player_reliability to authenticated, service_role;
