-- Launch cleanup (deferred minors from the P1/P2a reviews).

-- ══ Substitutes field only ═════════════════════════════════════════════════════════════════════════
-- A substitute (match_players.is_substitute) may take catches and run batters out, but never bats or bowls
-- (Law 24.1.2). record_ball and correct_ball both write ball_events, so one trigger covers both paths.
create function private.ball_players_not_substitutes()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (select 1 from public.match_players mp
              where mp.id in (new.batter_id, new.non_striker_id) and mp.is_substitute) then
    perform private.invalid_ball('substitute_batting', 'A substitute cannot bat.');
  end if;
  if exists (select 1 from public.match_players mp where mp.id = new.bowler_id and mp.is_substitute) then
    perform private.invalid_ball('substitute_bowling', 'A substitute cannot bowl.');
  end if;
  return new;
end;
$$;
create trigger ball_events_no_substitute_players
  before insert or update of batter_id, non_striker_id, bowler_id on public.ball_events
  for each row execute function private.ball_players_not_substitutes();

-- ══ Rate-limit key: bound the client-supplied part ═════════════════════════════════════════════════
-- The IP comes from request headers; cap it so a caller cannot grow private.rate_limits keys without bound.
create or replace function private.check_rate_limit(bucket text, max_per_window int, win interval)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  headers jsonb;
  ip text;
  k text;
  ws timestamptz;
  c int;
begin
  begin
    headers := nullif(current_setting('request.headers', true), '')::jsonb;
  exception when others then
    headers := null;
  end;
  ip := coalesce('u:' || (select auth.uid())::text,
                 nullif(headers ->> 'cf-connecting-ip', ''), nullif(headers ->> 'x-real-ip', ''),
                 nullif(headers ->> 'x-client-ip', ''), 'global');
  k := bucket || ':' || left(ip, 64);
  ws := date_bin(win, now(), timestamptz 'epoch');

  delete from private.rate_limits r where r.key = k and r.window_start < ws;

  insert into private.rate_limits as r (key, window_start, count)
  values (k, ws, 1)
  on conflict (key, window_start) do update set count = r.count + 1
  returning r.count into c;

  if c > max_per_window then
    perform private.raise_error('RATE_LIMITED', 'Too many requests, please try again later.');
  end if;
end;
$$;

-- ══ Fielding stats credit the second fielder of a run out ══════════════════════════════════════════
create or replace view private.fielding_events with (security_invoker = true) as
select e.match_id, m.season_id, m.competition_id, c.category as team_category, mp.player_id,
       case when e.dismissal_type = 'caught' and e.fielder_id = e.bowler_id then 'caught_bowled'
            when e.dismissal_type = 'caught' then 'catch'
            when e.dismissal_type = 'stumped' then 'stumping'
            else 'run_out' end as kind
  from public.ball_events e
  join public.matches m on m.id = e.match_id
  join public.competitions c on c.id = m.competition_id
  cross join lateral (values (e.fielder_id), (case when e.dismissal_type = 'run_out' and e.fielder2_id is distinct from e.fielder_id
                                                  then e.fielder2_id end)) f(id)
  join public.public_match_players mp on mp.id = f.id
 where e.dismissal_type in ('caught', 'stumped', 'run_out') and mp.player_id is not null;
