-- A 12th man: each side may name one substitute with its XI ({"is_substitute": true} on an entry). The substitute is
-- not counted in the XI, has no batting order, cannot be captain or wicket-keeper, and (existing rules) never bats or
-- bowls but may field (catches, run outs). Club 12th men are given by player_id, opposition ones by name / list id
-- like the rest of the XI, so they join the opponent's player list too.

create or replace function private.write_xi(match_id uuid, side public.team_side, xi jsonb, xi_size int, ours boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  entries jsonb;
  short boolean := false;
  n int;
  e jsonb;
  label text := side::text || '_xi';
  opp_id uuid;
  entry public.opposition_players;
  want_id uuid;
  nm text[];
  subs int;
begin
  if jsonb_typeof(xi) = 'array' then
    entries := xi;
  elsif jsonb_typeof(xi) = 'object' and jsonb_typeof(xi -> 'players') = 'array'
        and coalesce(jsonb_typeof(xi -> 'short_side'), 'boolean') in ('boolean', 'null') then
    entries := xi -> 'players';
    short := coalesce((xi ->> 'short_side')::boolean, false);
  else
    perform private.raise_error('INVALID_INPUT', label || ' must be {"short_side": bool, "players": [...]} or an array.');
  end if;

  -- A 12th man (is_substitute) is named with the XI but not counted in it: one per side at most.
  for e in select value from jsonb_array_elements(entries) loop
    if jsonb_typeof(e) = 'object' and coalesce(jsonb_typeof(e -> 'is_substitute'), 'boolean') <> 'boolean' then
      perform private.raise_error('INVALID_INPUT', label || ' contains a malformed entry.');
    end if;
  end loop;
  select count(*) filter (where coalesce((x.value ->> 'is_substitute')::boolean, false)) into subs
    from jsonb_array_elements(entries) x where jsonb_typeof(x.value) = 'object';
  if subs > 1 then
    perform private.raise_error('INVALID_INPUT', label || ' names more than one 12th man.');
  end if;
  if exists (select 1 from jsonb_array_elements(entries) x
              where jsonb_typeof(x.value) = 'object' and coalesce((x.value ->> 'is_substitute')::boolean, false)
                and (coalesce((x.value ->> 'is_captain')::boolean, false) or coalesce((x.value ->> 'is_keeper')::boolean, false))) then
    perform private.raise_error('INVALID_INPUT', label || ': the 12th man cannot be captain or wicket-keeper.');
  end if;

  n := jsonb_array_length(entries) - subs;
  if n > write_xi.xi_size or (n < write_xi.xi_size and not (short and n >= 2)) then
    perform private.raise_error('INVALID_INPUT', format(
      '%s has %s players; this match needs %s (fewer, minimum 2, only with "short_side": true).',
      label, n, write_xi.xi_size));
  end if;

  for e in select value from jsonb_array_elements(entries) loop
    if jsonb_typeof(e) <> 'object'
       or coalesce(jsonb_typeof(e -> 'is_captain'), 'boolean') <> 'boolean'
       or coalesce(jsonb_typeof(e -> 'is_keeper'), 'boolean') <> 'boolean'
       or coalesce(jsonb_typeof(e -> 'batting_order'), 'number') <> 'number'
       or coalesce(jsonb_typeof(e -> 'player_id'), 'string') <> 'string'
       or coalesce(jsonb_typeof(e -> 'name'), 'string') <> 'string'
       or coalesce(jsonb_typeof(e -> 'first_name'), 'string') <> 'string'
       or coalesce(jsonb_typeof(e -> 'last_name'), 'string') <> 'string'
       or coalesce(jsonb_typeof(e -> 'opposition_player_id'), 'string') <> 'string' then
      perform private.raise_error('INVALID_INPUT', label || ' contains a malformed entry.');
    end if;
    if (e ->> 'batting_order') is not null
       and not ((e ->> 'batting_order') ~ '^[0-9]{1,2}$' and (e ->> 'batting_order')::int between 1 and 99) then
      perform private.raise_error('INVALID_INPUT', label || ': batting_order must be a positive whole number.');
    end if;
    if ours then
      if (e ->> 'name') is not null or (e ->> 'first_name') is not null or (e ->> 'last_name') is not null
         or (e ->> 'opposition_player_id') is not null or (e ->> 'player_id') is null
         or (e ->> 'player_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
        perform private.raise_error('INVALID_INPUT', label || ': club players are given by player_id only.');
      end if;
      if not exists (select 1 from public.players p
                      where p.id = (e ->> 'player_id')::uuid and p.is_active and p.archived_at is null) then
        perform private.raise_error('INVALID_INPUT', label || ': unknown, inactive or archived player.');
      end if;
    else
      if (e ->> 'player_id') is not null
         or (private.opposition_entry_name(e, label) is null and (e ->> 'opposition_player_id') is null) then
        perform private.raise_error('INVALID_INPUT',
          label || ': opposition players are given by first_name + last_name and/or opposition_player_id only.');
      end if;
    end if;
  end loop;

  if (select count(*) from jsonb_array_elements(entries) x where (x.value ->> 'is_captain')::boolean) <> 1 then
    perform private.raise_error('INVALID_INPUT', label || ' must have exactly one captain.');
  end if;
  if (select count(*) from jsonb_array_elements(entries) x where (x.value ->> 'is_keeper')::boolean) <> 1 then
    perform private.raise_error('INVALID_INPUT', label || ' must have exactly one wicket-keeper.');
  end if;
  if ours and (select count(distinct lower(x.value ->> 'player_id')) from jsonb_array_elements(entries) x) <> n + subs then
    perform private.raise_error('INVALID_INPUT', label || ' lists a player more than once.');
  end if;
  if (select count(x.value ->> 'batting_order') <> count(distinct (x.value ->> 'batting_order')::int)
        from jsonb_array_elements(entries) x where not coalesce((x.value ->> 'is_substitute')::boolean, false)) then
    perform private.raise_error('INVALID_INPUT', label || ' repeats a batting_order.');
  end if;

  begin
    if ours then
      insert into public.match_players (match_id, side, player_id, batting_order, is_captain, is_keeper, is_substitute)
      select write_xi.match_id, write_xi.side, (x.value ->> 'player_id')::uuid,
             case when coalesce((x.value ->> 'is_substitute')::boolean, false) then null else (x.value ->> 'batting_order')::int end,
             coalesce((x.value ->> 'is_captain')::boolean, false),
             coalesce((x.value ->> 'is_keeper')::boolean, false),
             coalesce((x.value ->> 'is_substitute')::boolean, false)
        from jsonb_array_elements(entries) x;
    else
      select m.opponent_id into opp_id from public.matches m where m.id = write_xi.match_id;
      for e in select value from jsonb_array_elements(entries) loop
        -- 1. A usable id (this opponent's, not archived) wins. A stale one (removed, another opponent's, unknown) falls
        --    back to the name, so setup at the ground is never blocked by an admin's tidy-up.
        entry := null;
        want_id := case when (e ->> 'opposition_player_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                        then (e ->> 'opposition_player_id')::uuid end;
        if want_id is not null then
          select * into entry from public.opposition_players op
           where op.id = want_id and op.opponent_id = opp_id and op.archived_at is null;
        end if;
        if entry.id is null then
          nm := private.opposition_entry_name(e, label);
          if nm is null then
            perform private.raise_error('INVALID_INPUT', label || ': unknown opposition player.');
          end if;
          -- 2. The same first name + surname (case-insensitive) on the list: reuse it; 3. else a removed one: restore
          --    it; 4. else add it.
          select * into entry from public.opposition_players op
           where op.opponent_id = opp_id and op.archived_at is null
             and lower(op.first_name) = lower(nm[1]) and lower(op.last_name) = lower(nm[2]);
          if entry.id is null then
            update public.opposition_players op set archived_at = null
             where op.id = (select a.id from public.opposition_players a
                             where a.opponent_id = opp_id and a.archived_at is not null
                               and lower(a.first_name) = lower(nm[1]) and lower(a.last_name) = lower(nm[2])
                             order by a.archived_at desc limit 1)
            returning * into entry;
          end if;
          if entry.id is null then
            insert into public.opposition_players (opponent_id, first_name, last_name, first_match_id)
            values (opp_id, nm[1], nm[2], write_xi.match_id) returning * into entry;
          end if;
        end if;
        insert into public.match_players (match_id, side, display_name, opposition_player_id, batting_order, is_captain, is_keeper, is_substitute)
        values (write_xi.match_id, write_xi.side, entry.name, entry.id,
                case when coalesce((e ->> 'is_substitute')::boolean, false) then null else (e ->> 'batting_order')::int end,
                coalesce((e ->> 'is_captain')::boolean, false), coalesce((e ->> 'is_keeper')::boolean, false),
                coalesce((e ->> 'is_substitute')::boolean, false));
      end loop;
      -- amend_match_setup rewrites the XI: entries this match created and no longer uses go (a typo fixed before the
      -- first ball leaves nothing on the list).
      delete from public.opposition_players op
       where op.first_match_id = write_xi.match_id
         and not exists (select 1 from public.match_players mp where mp.opposition_player_id = op.id);
    end if;
  exception when unique_violation then
    perform private.raise_error('INVALID_INPUT', label || ' lists a player more than once, or a player is already in this match.');
  end;
end;
$$;
