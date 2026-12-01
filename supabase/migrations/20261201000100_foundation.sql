-- Foundation: extensions, schemas, default privileges, enums, shared helpers.

-- pgcrypto is preinstalled in the extensions schema by the Supabase image.
create extension pg_cron;

create schema private;
create schema audit;

-- Default privileges: nothing is granted implicitly; every grant is explicit.
-- Migrations run as postgres, which owns every object created here (supabase_admin defaults
-- cannot be altered from a migration and do not apply to postgres-owned objects).
alter default privileges for role postgres in schema public revoke all on tables from public, anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from public, anon, authenticated;
alter default privileges for role postgres in schema public revoke all on functions from public, anon, authenticated;
alter default privileges for role postgres in schema private revoke all on tables from public, anon, authenticated;
alter default privileges for role postgres in schema private revoke all on sequences from public, anon, authenticated;
alter default privileges for role postgres in schema private revoke all on functions from public, anon, authenticated;
alter default privileges for role postgres in schema audit revoke all on tables from public, anon, authenticated;
alter default privileges for role postgres in schema audit revoke all on sequences from public, anon, authenticated;
alter default privileges for role postgres in schema audit revoke all on functions from public, anon, authenticated;
-- Function EXECUTE is granted to PUBLIC by default outside any schema scope.
alter default privileges for role postgres revoke execute on functions from public;


grant usage on schema private to anon, authenticated;

-- Enums
create type public.match_status as enum ('upcoming','in_progress','innings_break','completed','abandoned','cancelled');
create type public.match_format as enum ('t20','odi','test','hundred','club');
create type public.innings_status as enum ('pending','in_progress','completed','declared');
create type public.extras_type as enum ('wide','no_ball','bye','leg_bye','penalty');
create type public.dismissal_type as enum (
  'bowled','caught','lbw','run_out','stumped','hit_wicket',
  'handled_ball','obstructing_field','timed_out','retired_hurt','retired_out'
);
create type public.competition_type as enum ('league','cup','friendly','tour');
create type public.toss_decision as enum ('bat','field');
create type public.team_side as enum ('home','away');
create type public.match_result_type as enum ('win','loss','tie','no_result','abandoned','draw');
create type public.capability as enum ('admin','coach','scorer','shop');

-- Trigger helpers (SECURITY INVOKER; they only touch NEW)
create function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create function private.set_created_by()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.created_by := auth.uid();
  return new;
end;
$$;

-- Error contract: P0001, MESSAGE = stable code, DETAIL = human text.
create function private.raise_error(code text, detail text)
returns void
language plpgsql
set search_path = ''
as $$
begin
  raise exception using errcode = 'P0001', message = code, detail = detail;
end;
$$;

-- Every private RPC implementation calls this first; the audit trigger reads app.source.
create function private.begin_rpc(name text)
returns void
language plpgsql
set search_path = ''
as $$
begin
  perform set_config('app.source', 'rpc:' || name, true);
end;
$$;

-- Rate limiting (fixed windows, keyed by bucket + client IP)
create table private.rate_limits (
  key text not null,
  window_start timestamptz not null,
  count int not null default 0,
  primary key (key, window_start)
);
alter table private.rate_limits enable row level security;

create function private.check_rate_limit(bucket text, max_per_window int, win interval)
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
  ip := coalesce(nullif(headers ->> 'x-client-ip', ''), 'global');
  k := bucket || ':' || ip;
  ws := date_bin(win, now(), timestamptz 'epoch');

  -- Opportunistic cleanup of expired windows for this key.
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
