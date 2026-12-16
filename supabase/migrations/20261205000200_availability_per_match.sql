-- P4-5: availability per match. A window still groups a weekend (or any run of fixtures), but a response can now
-- be given per fixture linked to it. Evolves player_availability instead of adding a parallel table:
--   match_id IS NULL      = the answer covers the whole window (every match linked to it: all existing rows)
--   match_id = <fixture>  = the answer for that one match; it wins over the window-wide answer for that match
-- The deadline stays on the window. Guardians, the club-writable check, RLS and audit are unchanged.

-- ══ player_availability: surrogate key + match_id ══════════════════════════════════════════════════
alter table public.player_availability drop constraint player_availability_pkey;
alter table public.player_availability add column id uuid not null default gen_random_uuid();
alter table public.player_availability add primary key (id);
alter table public.player_availability
  add column match_id uuid references public.matches(id) on delete cascade;
create unique index player_availability_window_player_uidx
  on public.player_availability (window_id, player_id) where match_id is null;
create unique index player_availability_match_player_uidx
  on public.player_availability (match_id, player_id) where match_id is not null;
create index player_availability_window_match_idx on public.player_availability (window_id, match_id);
comment on column public.player_availability.match_id is
  'NULL = answer for the whole window (every match linked to it). Set = answer for that match only; it overrides the window-wide answer for that match. The match must be linked to window_id.';

-- window_id, player_id and match_id are immutable; a per-match answer must belong to a match linked to the window.
create or replace function private.player_availability_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and (new.window_id is distinct from old.window_id or new.player_id is distinct from old.player_id
                           or new.match_id is distinct from old.match_id) then
    raise exception 'window_id and player_id are immutable' using errcode = '42501';
  end if;
  if tg_op = 'INSERT' and new.match_id is not null
     and not exists (select 1 from public.matches m where m.id = new.match_id and m.availability_window_id = new.window_id) then
    raise exception 'match is not linked to this window' using errcode = '23514';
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

-- ══ submit ═════════════════════════════════════════════════════════════════════════════════════════
-- Shared core (no begin_rpc: each public RPC sets its own audit source).
create function private.record_availability(p_window_id uuid, p_player_id uuid, p_match_id uuid, p_status text, p_note text)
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
  perform private.assert_writable();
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

create or replace function private.submit_availability_impl(window_id uuid, player_id uuid, status text, note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.begin_rpc('submit_availability');
  perform private.record_availability(window_id, player_id, null, status, note);
end;
$$;

create function private.submit_match_availability_impl(window_id uuid, player_id uuid, match_id uuid, status text, note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.begin_rpc('submit_match_availability');
  perform private.record_availability(window_id, player_id, match_id, status, note);
end;
$$;
create function public.submit_match_availability(window_id uuid, player_id uuid, match_id uuid, status text, note text)
returns void language sql security invoker set search_path = ''
as $$ select private.submit_match_availability_impl(window_id, player_id, match_id, status, note); $$;
revoke execute on function private.record_availability(uuid, uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function private.record_availability(uuid, uuid, uuid, text, text) to authenticated;
grant execute on function private.submit_match_availability_impl(uuid, uuid, uuid, text, text) to authenticated;
grant execute on function public.submit_match_availability(uuid, uuid, uuid, text, text) to authenticated;
revoke execute on function public.submit_match_availability(uuid, uuid, uuid, text, text) from public, anon;
revoke execute on function private.submit_match_availability_impl(uuid, uuid, uuid, text, text) from public, anon;

-- ══ match_availability: the effective answer per match ═════════════════════════════════════════════
-- One row per (match linked to a window, player who answered): the per-match answer if there is one, else the
-- window-wide answer. security_invoker, so the caller sees only rows of player_availability they may read
-- (self, dependants, coach, admin). The selection screen reads this.
create view public.match_availability with (security_invoker = true) as
select m.id as match_id, pa.window_id, pa.player_id, pa.status, pa.note, pa.submitted_at,
       (pa.match_id is null) as whole_window
  from public.matches m
  join public.player_availability pa
    on pa.window_id = m.availability_window_id
   and (pa.match_id = m.id
        or (pa.match_id is null
            and not exists (select 1 from public.player_availability o
                             where o.window_id = pa.window_id and o.player_id = pa.player_id and o.match_id = m.id)));
comment on view public.match_availability is
  'Effective availability per match and player: their answer for that match, else their whole-window answer (whole_window = true). Players who have not answered have no row.';
grant select on public.match_availability to authenticated, service_role;

-- ══ reminders: only players still missing an answer ════════════════════════════════════════════════
-- Missing = no whole-window answer and (the window has no upcoming match, or some upcoming match has no answer).
create or replace function private.send_availability_reminders()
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

-- ══ player_reliability: counts answers per match ═══════════════════════════════════════════════════
-- An "answer" is the effective response for one match linked to a window; a window with no linked match counts
-- its whole-window answer once. Column names are unchanged (total_windows = answered matches/windows).
create or replace view public.player_reliability with (security_invoker = true) as
with answers as (
  select ma.player_id, aw.season_id, ma.status
    from public.match_availability ma
    join public.availability_windows aw on aw.id = ma.window_id
  union all
  select pa.player_id, aw.season_id, pa.status
    from public.player_availability pa
    join public.availability_windows aw on aw.id = pa.window_id
   where pa.match_id is null
     and not exists (select 1 from public.matches m where m.availability_window_id = pa.window_id)
),
window_totals as (
  select a.player_id, a.season_id,
         count(*) as total_windows,
         count(*) filter (where a.status = 'available') as available_count,
         count(*) filter (where a.status = 'unavailable') as unavailable_count,
         count(*) filter (where a.status = 'tentative') as tentative_count
    from answers a
   group by a.player_id, a.season_id
),
selection_totals as (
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
),
pairs as (
  select wt.player_id, wt.season_id from window_totals wt
  union
  select p.id, aw.season_id
    from public.players p
   cross join (select distinct w.season_id from public.availability_windows w) aw
   where p.archived_at is null and p.is_active
     and ((select private.has_capability('coach')) or (select private.has_capability('admin'))
          or p.id in (select private.guardian_player_ids()))
)
select p.id as player_id,
       p.first_name || ' ' || p.last_name as player_name,
       t.season_id,
       coalesce(w.total_windows, 0) as total_windows,
       coalesce(w.available_count, 0) as available_count,
       coalesce(w.unavailable_count, 0) as unavailable_count,
       coalesce(w.tentative_count, 0) as tentative_count,
       round(w.available_count::numeric / nullif(w.total_windows, 0) * 100, 1) as availability_rate,
       coalesce(st.times_selected, 0) as times_selected,
       coalesce(st.times_withdrawn, 0) as times_withdrawn,
       coalesce(st.times_did_not_play, 0) as times_did_not_play,
       round((coalesce(st.times_selected, 0) - coalesce(st.times_withdrawn, 0) - coalesce(st.times_did_not_play, 0))::numeric
             / nullif(coalesce(st.times_selected, 0), 0) * 100, 1) as commitment_rate
  from pairs t
  join public.players p on p.id = t.player_id
  left join window_totals w on w.player_id = t.player_id and w.season_id = t.season_id
  left join selection_totals st on st.player_id = t.player_id and st.season_id = t.season_id;
comment on view public.player_reliability is
  'Per player per season. availability_rate = available / answered matches (each match linked to a window counts its effective answer: per-match, else whole-window; a window with no match counts once; total_windows is that count; NULL with no answers; coaches, admins and guardians also see zero-answer rows for active players in seasons that have windows). commitment_rate = (times_selected - times_withdrawn - times_did_not_play) / times_selected, over announced selections; coach removals (withdrawal_kind = coach) are excluded entirely, and did_not_play counts only if the player had confirmed.';
