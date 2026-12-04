-- Opposition player lists: a lasting list of players per opponent club, so a scorer picks returning players instead
-- of retyping them and each person keeps one identity across matches (staff-only stats come later).
-- Entries are created by private.write_xi (20261204001400) when an opposition XI is entered; clients never insert or
-- delete them. Admins rename (rename_opposition_player) and remove / restore (archived_at). Staff only: no anon grant,
-- no public view; public scorecards keep match_players.display_name.

create table public.opposition_players (
  id uuid primary key default gen_random_uuid(),
  opponent_id uuid not null references public.opponents(id) on delete restrict,
  first_name text not null check (first_name = btrim(first_name) and length(first_name) between 1 and 50),
  last_name text not null check (last_name = btrim(last_name) and length(last_name) between 1 and 50),
  -- 'First Surname': what the scorer's picker shows and what match_players.display_name copies.
  name text generated always as (first_name || ' ' || last_name) stored,
  archived_at timestamptz,
  -- The match whose setup created the entry (null when created otherwise); write_xi removes the entries a match
  -- created and no longer uses, so a typo fixed before the first ball leaves nothing behind.
  first_match_id uuid references public.matches(id) on delete set null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.opposition_players is
  'Players of an opponent club, reused across matches. Staff only (scorer, coach, admin). Removing = archived_at.';
create index opposition_players_opponent_id_idx on public.opposition_players (opponent_id);
create index opposition_players_first_match_id_idx on public.opposition_players (first_match_id);
create unique index opposition_players_active_name
  on public.opposition_players (opponent_id, lower(first_name), lower(last_name)) where archived_at is null;
create trigger opposition_players_updated_at before update on public.opposition_players
  for each row execute function private.set_updated_at();

alter table public.opposition_players enable row level security;
create policy opposition_players_select on public.opposition_players for select to authenticated
  using ((select private.has_capability('scorer')) or (select private.has_capability('coach'))
         or (select private.has_capability('admin')));
create policy opposition_players_update on public.opposition_players for update to authenticated
  using ((select private.has_capability('admin')) and (select private.club_writable()))
  with check ((select private.has_capability('admin')) and (select private.club_writable()));
grant select on public.opposition_players to authenticated;
grant update (archived_at) on public.opposition_players to authenticated;
grant select, insert, update, delete on public.opposition_players to service_role;
select private.attach_audit('public.opposition_players');

-- ── match_players → list entry ─────────────────────────────────────────────
alter table public.match_players
  add column opposition_player_id uuid references public.opposition_players(id) on delete restrict,
  add constraint match_players_opposition_player_only_for_opposition
    check (opposition_player_id is null or player_id is null);
create index match_players_opposition_player_id_idx on public.match_players (opposition_player_id);
create unique index match_players_one_opposition_player_per_match on public.match_players (match_id, opposition_player_id)
  where opposition_player_id is not null;

-- ── rename (admin) ──────────────────────────────────────────────────────────
create function private.rename_opposition_player_impl(opposition_player_id uuid, first_name text, last_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  entry public.opposition_players;
  first text := btrim(coalesce(rename_opposition_player_impl.first_name, ''));
  last text := btrim(coalesce(rename_opposition_player_impl.last_name, ''));
begin
  perform private.begin_rpc('rename_opposition_player');
  if not private.has_capability('admin') then
    perform private.raise_error('FORBIDDEN', 'Only an admin can rename opposition players.');
  end if;
  perform private.assert_writable();
  if length(first) not between 1 and 50 or length(last) not between 1 and 50 then
    perform private.raise_error('INVALID_INPUT', 'First name and surname are each 1 to 50 characters.');
  end if;
  select * into entry from public.opposition_players op where op.id = rename_opposition_player_impl.opposition_player_id
    for update;
  if not found then
    perform private.raise_error('NOT_FOUND', 'Unknown opposition player.');
  end if;
  if exists (select 1 from public.opposition_players op
              where op.opponent_id = entry.opponent_id and op.id <> entry.id and op.archived_at is null
                and lower(op.first_name) = lower(first) and lower(op.last_name) = lower(last)) then
    perform private.raise_error('DUPLICATE_NAME', 'Another player on this list already has that name.');
  end if;
  update public.opposition_players op set first_name = first, last_name = last where op.id = entry.id;
end;
$$;

create function public.rename_opposition_player(opposition_player_id uuid, first_name text, last_name text)
returns void language sql security invoker set search_path = ''
as $$ select private.rename_opposition_player_impl(opposition_player_id, first_name, last_name); $$;

comment on function public.rename_opposition_player(uuid, text, text) is
  'Admin only. Renames an opposition player list entry (past scorecards keep their per-match name). Errors: '
  'FORBIDDEN, CLUB_SUSPENDED, INVALID_INPUT, NOT_FOUND, DUPLICATE_NAME (another active entry of the opponent has it).';

revoke execute on function
  private.rename_opposition_player_impl(uuid, text, text),
  public.rename_opposition_player(uuid, text, text)
  from public, anon;
grant execute on function
  private.rename_opposition_player_impl(uuid, text, text),
  public.rename_opposition_player(uuid, text, text)
  to authenticated;
