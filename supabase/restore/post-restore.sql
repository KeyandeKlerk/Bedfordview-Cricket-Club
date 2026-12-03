-- Restore (P3-8), last step. pg_cron jobs are not part of a logical dump: re-create them by replaying every
-- cron.schedule / cron.unschedule statement recorded in the restored migration history, in migration order
-- (cron.schedule upserts by job name, so the result matches a database that ran the migrations).
do $$
declare
  st text;
begin
  for st in
    select s
      from supabase_migrations.schema_migrations m, unnest(m.statements) with ordinality u(s, n)
     where s ~* '^\s*(--[^\n]*\n\s*)*select\s+cron\.(un)?schedule\s*\('
     order by m.version, u.n
  loop
    execute st;
  end loop;
end
$$;

-- Vault secrets are not in the dump either: transactional email stays off until the operator re-runs
-- private.configure_email (see docs/RESTORE_RUNBOOK.md).
select jobname, schedule from cron.job order by jobname;
select 'players' as what, count(*) from public.players
union all select 'matches', count(*) from public.matches
union all select 'ball_events', count(*) from public.ball_events
union all select 'orders', count(*) from public.orders
union all select 'auth users', count(*) from auth.users
union all select 'audit rows', count(*) from audit.log;
