-- P3-5: demo deployments. A demo club is flagged by the operator (club_entitlements.is_demo, service_role only);
-- the nightly reset (scripts/reset-demo.mjs, which also requires DEPLOYMENT_KIND=demo) calls private.reset_demo()
-- and then re-applies supabase/seed.sql + supabase/demo/after-seed.sql. Nothing here is callable by app users.

alter table public.club_entitlements add column is_demo boolean not null default false;
comment on column public.club_entitlements.is_demo is
  'Operator-only: this deployment is a demo whose data may be wiped by private.reset_demo().';

create function private.assert_demo()
returns void
language plpgsql
set search_path = ''
as $$
begin
  if not coalesce((select e.is_demo from public.club_entitlements e), false) then
    perform private.raise_error('FORBIDDEN', 'Not a demo deployment (club_entitlements.is_demo is false).');
  end if;
end;
$$;

-- Wipes every club data table (all of public except club_settings / club_entitlements, so new tables are
-- included automatically), the private scoring/rate-limit state and all auth users. Demo only.
create function private.reset_demo()
returns void
language plpgsql
set search_path = ''
as $$
declare
  tables text;
begin
  perform private.assert_demo();
  perform set_config('app.source', 'demo-reset', true);
  select string_agg(format('public.%I', tablename), ', ' order by tablename) into tables
    from pg_catalog.pg_tables
   where schemaname = 'public' and tablename not in ('club_settings', 'club_entitlements');
  execute 'truncate ' || tables || ', private.scoring_sessions, private.rate_limits, private.undone_balls restart identity cascade';
  delete from auth.users;
end;
$$;

revoke all on function private.assert_demo() from public, anon, authenticated, service_role;
revoke all on function private.reset_demo() from public, anon, authenticated, service_role;
