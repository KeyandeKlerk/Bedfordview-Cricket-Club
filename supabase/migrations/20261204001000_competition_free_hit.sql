-- Free hit after a no-ball as a playing condition: a competition default (some competitions play without free hits),
-- copied to each new fixture unless the fixture sets its own, and changeable by the scorer until the first ball.

-- ── competition default ─────────────────────────────────────────────────────
alter table public.competitions add column free_hit_on_no_ball boolean not null default true;
comment on column public.competitions.free_hit_on_no_ball is
  'Playing condition: a no-ball gives the next delivery a free hit. Default for the competition''s new fixtures.';

-- A fixture inserted without the flag takes the competition's (the column default would otherwise win before the
-- defaults trigger runs).
alter table public.matches alter column free_hit_on_no_ball drop default;

create or replace function private.matches_apply_defaults()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  comp public.competitions;
begin
  select * into comp from public.competitions c where c.id = new.competition_id;
  new.match_format := coalesce(new.match_format, comp.match_format);
  new.overs_per_innings := coalesce(new.overs_per_innings, comp.overs_per_innings);
  new.xi_size := coalesce(new.xi_size, comp.xi_size,
    (select s.default_xi_size from public.club_settings s));
  new.last_man_stands := coalesce(new.last_man_stands, comp.last_man_stands);
  new.max_overs_per_bowler := coalesce(new.max_overs_per_bowler, comp.max_overs_per_bowler);
  new.free_hit_on_no_ball := coalesce(new.free_hit_on_no_ball, comp.free_hit_on_no_ball, true);
  new.scoring_mode := coalesce(new.scoring_mode,
    (select s.default_scoring_mode from public.club_settings s));
  return new;
end;
$$;

-- ── scorer: change it before the first ball ─────────────────────────────────
-- Lock holder only, while the match is upcoming or started with no ball recorded yet (record_ball reads the flag for
-- every delivery, so changing it later would leave earlier no-balls inconsistent). Audited through the matches
-- audit trigger (source rpc:set_match_free_hit).
create function private.set_match_free_hit_impl(match_id uuid, free_hit boolean, session_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.matches;
begin
  perform private.begin_rpc('set_match_free_hit');
  perform private.assert_scorer();
  if set_match_free_hit_impl.free_hit is null then
    perform private.raise_error('INVALID_INPUT', 'free_hit is required.');
  end if;
  m := private.lock_match(set_match_free_hit_impl.match_id);
  perform private.assert_lock_holder(m.id, set_match_free_hit_impl.session_id);
  if m.status not in ('upcoming', 'in_progress') then
    perform private.raise_error('INVALID_TRANSITION', 'Playing conditions can only change before the match is under way.');
  end if;
  -- Same ordering as amend_match_setup: lock the innings rows so a concurrent record_ball is seen or waits.
  perform 1 from public.innings i where i.match_id = m.id for update;
  if exists (select 1 from public.ball_events b where b.match_id = m.id) then
    perform private.raise_error('MATCH_STARTED', 'The first ball has been bowled; the free-hit rule can no longer change.');
  end if;
  update public.matches x set free_hit_on_no_ball = set_match_free_hit_impl.free_hit where x.id = m.id;
end;
$$;

create function public.set_match_free_hit(match_id uuid, free_hit boolean, session_id uuid default null)
returns void language sql security invoker set search_path = ''
as $$ select private.set_match_free_hit_impl(match_id, free_hit, session_id); $$;

comment on function public.set_match_free_hit(uuid, boolean, uuid) is
  'Lock holder only (scorer). Sets matches.free_hit_on_no_ball before the first ball of an upcoming or started '
  'match. Errors: INVALID_INPUT, NOT_FOUND, NOT_LOCK_HOLDER, INVALID_TRANSITION (finished / innings break), '
  'MATCH_STARTED (a ball has been recorded).';

revoke execute on function
  private.set_match_free_hit_impl(uuid, boolean, uuid),
  public.set_match_free_hit(uuid, boolean, uuid)
  from public, anon;
grant execute on function
  private.set_match_free_hit_impl(uuid, boolean, uuid),
  public.set_match_free_hit(uuid, boolean, uuid)
  to authenticated;
