-- Follow-ups to teams and squads: a player added to a squad is told about its open availability requests at once, and a
-- hidden junior is counted on the public team sheet (no id, no batting position) instead of leaving it one short.

-- Tells newly added players (and a junior's guardians) about each open request to this team that did not ask them
-- before: not those already asked through another team, those who answered, or those told earlier (removed, added again).
create function private.notify_squad_additions(team_id uuid, season_id uuid, added uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
begin
  for r in
    select w.id as window_id, w.title, w.deadline, p.id as player_id, p.user_id, u.uid, tm.name as team_name
      from public.availability_windows w
      join public.teams tm on tm.id = notify_squad_additions.team_id
      join public.players p on p.id = any (notify_squad_additions.added)
      cross join lateral private.player_recipient_users(p.id) u(uid)
     where w.season_id = notify_squad_additions.season_id and w.deadline > now()
       and notify_squad_additions.team_id = any (w.team_ids)
       and p.id in (select private.window_asks(w.id))
       and not exists (select 1 from public.team_players tp join public.teams o on o.id = tp.team_id and (o.category = 'senior' or p.is_junior)
                        where tp.player_id = p.id and tp.season_id = w.season_id and tp.team_id <> tm.id and tp.team_id = any (w.team_ids))
       and not exists (select 1 from public.player_availability a where a.window_id = w.id and a.player_id = p.id)
  loop
    -- The player's own first notice has no player in its key; a guardian's may have been about another child.
    if r.uid is not distinct from r.user_id and exists (
         select 1 from public.notifications n where n.idempotency_key = 'availability_window:' || r.window_id || ':' || r.uid) then
      continue;
    end if;
    perform private.notify(r.uid, 'availability_window', 'Availability requested: ' || r.title,
      'You or your child joined the ' || r.team_name || ' squad. Please mark availability before the deadline.',
      jsonb_build_object('window_id', r.window_id, 'deadline', r.deadline),
      'availability_window:' || r.window_id || ':' || r.player_id || ':' || r.uid);
  end loop;
end;
$$;
revoke execute on function private.notify_squad_additions(uuid, uuid, uuid[]) from public, anon, authenticated;

create or replace function private.save_squad_impl(team_id uuid, season_id uuid, player_ids uuid[], expected uuid[])
returns int
language plpgsql
security definer
set search_path = ''
as $$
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
$$;

create or replace function private.public_selections_rows()
returns table (match_id uuid, player_id uuid, status text, "position" int, role text)
language sql
stable
security definer
set search_path = ''
as $$
  select s.match_id,
         case when h.hidden then null else s.player_id end,
         s.status,
         case when h.hidden then null else s."position" end,
         s.role
    from public.selections s
    join public.players p on p.id = s.player_id
    cross join lateral (select p.is_junior and (select c.junior_display from public.club_settings c limit 1) = 'hidden' as hidden) h
   where s.announced_at is not null
     and p.archived_at is null;
$$;
