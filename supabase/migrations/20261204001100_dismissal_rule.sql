-- Dismissal rules in one place: private.dismissal_rule says which dismissals a delivery allows (wide, no-ball, bye /
-- leg-bye, free hit). validate_ball (record_ball / correct_ball) now calls it instead of inline lists, and
-- supabase/tests/database/041_laws_matrix.test.sql checks it, cell by cell, against the Laws table
-- supabase/tests/fixtures/laws_dismissals.json — the same table the app's validators are tested against.
-- Behaviour is unchanged.

create function private.dismissal_rule(extras_type public.extras_type, dismissal_type public.dismissal_type, free_hit boolean)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when dismissal_type is null then null
    when extras_type = 'wide'
         and dismissal_type <> all (array['run_out', 'stumped', 'hit_wicket', 'obstructing_field', 'handled_ball']::public.dismissal_type[])
      then 'wide_dismissal'
    when extras_type = 'no_ball'
         and dismissal_type <> all (array['run_out', 'obstructing_field', 'handled_ball']::public.dismissal_type[])
      then 'no_ball_dismissal'
    when extras_type in ('bye', 'leg_bye')
         and dismissal_type = any (array['caught', 'bowled', 'lbw', 'hit_wicket']::public.dismissal_type[])
      then 'bye_dismissal'
    when coalesce(free_hit, false)
         and dismissal_type <> all (array['run_out', 'obstructing_field', 'handled_ball']::public.dismissal_type[])
      then 'free_hit_dismissal'
  end;
$$;
comment on function private.dismissal_rule(public.extras_type, public.dismissal_type, boolean) is
  'NULL when the dismissal is possible off this delivery, else the INVALID_BALL code (wide_dismissal, '
  'no_ball_dismissal, bye_dismissal, free_hit_dismissal). Tested against supabase/tests/fixtures/laws_dismissals.json.';

create or replace function private.validate_ball(r public.ball_events, inn public.innings, m public.matches, st jsonb)
returns void
language plpgsql
set search_path = ''
as $$
declare
  bat_side public.team_side := inn.batting_side;
  side_size int;
  wickets int;
  all_out boolean;
  is_penalty boolean;
  outs uuid[];
  either_end constant public.dismissal_type[] := array['run_out', 'obstructing_field', 'retired_hurt', 'retired_out', 'timed_out']::public.dismissal_type[];
  rule text;
  retirements constant public.dismissal_type[] := array['retired_hurt', 'retired_out', 'timed_out']::public.dismissal_type[];
begin
  -- Innings complete. Penalty events are exempt: MCC Law 41 penalty runs may be awarded after the final
  -- ball or wicket. Retirements are not exempt.
  select count(*) into side_size from public.match_players mp
   where mp.match_id = m.id and mp.side = bat_side and not mp.is_substitute;
  wickets := (st ->> 'team_wickets')::int;
  all_out := wickets >= side_size - (case when m.last_man_stands then 0 else 1 end);
  is_penalty := r.is_non_delivery and r.extras_type is not distinct from 'penalty';
  if not is_penalty then
    if (st ->> 'legal_balls')::int >= 6 * coalesce(inn.total_overs_override, m.overs_per_innings) then
      perform private.invalid_ball('overs_complete', 'All overs in this innings have been bowled.');
    end if;
    if all_out then
      perform private.invalid_ball('all_out', 'The batting side is all out.');
    end if;
  end if;

  -- Non-deliveries: a penalty, or a retirement / timed out, with no runs.
  if r.is_non_delivery then
    if not ((r.extras_type = 'penalty' and r.dismissal_type is null and r.runs_off_bat = 0)
         or (r.extras_type is null and r.dismissal_type = any (retirements) and r.runs_off_bat = 0 and r.extras_runs = 0)) then
      perform private.invalid_ball('non_delivery_mismatch',
        'A non-delivery is a penalty (extras_type penalty) or a retirement / timed out, with no runs off the bat.');
    end if;
  elsif r.extras_type = 'penalty' or r.dismissal_type = any (retirements) then
    perform private.invalid_ball('non_delivery_mismatch', 'Penalties, retirements and timed out are non-deliveries.');
  end if;

  -- Who is on the field.
  if r.batter_id is null or r.non_striker_id is null
     or (select count(*) from public.match_players mp
          where mp.id in (r.batter_id, r.non_striker_id) and mp.match_id = m.id and mp.side = bat_side) <> 2 then
    if r.batter_id is not distinct from r.non_striker_id and r.batter_id is not null then
      perform private.invalid_ball('batters_not_distinct', 'Striker and non-striker must be different players.');
    end if;
    perform private.invalid_ball('batter_not_batting_side', 'Striker and non-striker must be batting-side players in this match.');
  end if;
  if r.bowler_id is null or not exists (select 1 from public.match_players mp
      where mp.id = r.bowler_id and mp.match_id = m.id and mp.side <> bat_side) then
    perform private.invalid_ball('bowler_not_fielding_side', 'The bowler must be a fielding-side player in this match.');
  end if;
  if exists (select 1 from unnest(array[r.fielder_id, r.fielder2_id]) f(id)
              where f.id is not null and not exists (select 1 from public.match_players mp
                where mp.id = f.id and mp.match_id = m.id and mp.side <> bat_side)) then
    perform private.invalid_ball('fielder_not_fielding_side', 'Fielders must be fielding-side players in this match.');
  end if;
  outs := array(select jsonb_array_elements_text(st -> 'out_player_ids')::uuid);
  -- Once only one batter is left (last man stands, or a penalty after all out), the non-striker column
  -- names the departed partner.
  if r.batter_id = any (outs)
     or (r.non_striker_id = any (outs)
         and not ((m.last_man_stands and wickets = side_size - 1) or (is_penalty and all_out))) then
    perform private.invalid_ball('batter_already_out', 'A dismissed batter cannot be at the crease.');
  end if;
  -- A placeholder non-striker (above) is already out and cannot be dismissed again.
  if r.dismissed_player_id = any (outs) then
    perform private.invalid_ball('batter_already_out', 'This player is already out.');
  end if;

  -- Dismissals.
  if r.dismissal_type is not null and r.dismissed_player_id is not null then
    if not (r.dismissed_player_id = r.batter_id
            or (r.dismissal_type = any (either_end) and r.dismissed_player_id = r.non_striker_id)) then
      perform private.invalid_ball('dismissed_not_at_crease', format(
        'For %s the dismissed player must be the striker%s.', r.dismissal_type,
        case when r.dismissal_type = any (either_end) then ' or non-striker' else '' end));
    end if;
    -- Which dismissals each delivery allows: private.dismissal_rule (tested against the Laws table).
    rule := private.dismissal_rule(r.extras_type, r.dismissal_type, not r.is_non_delivery and (st ->> 'free_hit')::boolean);
    if rule is not null then
      perform private.invalid_ball(rule, case rule
        when 'wide_dismissal' then format('%s is not possible off a wide.', r.dismissal_type)
        when 'no_ball_dismissal' then format('%s is not possible off a no-ball.', r.dismissal_type)
        when 'bye_dismissal' then format('%s is not possible off a %s.', r.dismissal_type, r.extras_type)
        else format('%s is not possible on a free hit.', r.dismissal_type) end);
    end if;
  end if;

  -- Bowling restrictions (deliveries only).
  if not r.is_non_delivery then
    if (st -> 'previous_over_bowler_ids') ? r.bowler_id::text then
      perform private.invalid_ball('bowler_consecutive_overs', 'A bowler may not bowl two consecutive overs, or part of them.');
    end if;
    if m.max_overs_per_bowler is not null and not ((st -> 'current_over_bowler_ids') ? r.bowler_id::text)
       and coalesce((st -> 'bowler_overs' ->> r.bowler_id::text)::int, 0) >= m.max_overs_per_bowler then
      perform private.invalid_ball('bowler_over_limit', format('This bowler has bowled the maximum of %s overs.', m.max_overs_per_bowler));
    end if;
  end if;
end;
$$;
-- No grants: called only from SECURITY DEFINER functions owned by postgres.
