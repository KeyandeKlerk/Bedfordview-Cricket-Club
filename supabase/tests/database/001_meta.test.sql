begin;
select plan(7);

select is(
  (select count(*) from pg_tables where schemaname = 'public' and not rowsecurity),
  0::bigint,
  'rls_enabled_on_all_public_tables'
);

select is(
  (select count(*) from pg_policies
    where schemaname = 'public' and cmd <> 'SELECT'
      and (qual = 'true' or with_check = 'true')),
  0::bigint,
  'no_permissive_true_write_policies'
);

select is(
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosecdef),
  0::bigint,
  'no_security_definer_in_public'
);

select is(
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('private', 'audit') and p.prosecdef
      and not coalesce(p.proconfig @> array['search_path=""'], false)),
  0::bigint,
  'definer_functions_pin_search_path'
);

select is(
  (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'v'
      and not coalesce(c.reloptions @> array['security_invoker=true'], false)),
  0::bigint,
  'all_public_views_security_invoker'
);

select is(
  (select count(*) from pg_constraint c
    join pg_namespace n on n.oid = c.connamespace
    where c.contype = 'f' and n.nspname = 'public'
      and not exists (
        select 1 from pg_index i
        where i.indrelid = c.conrelid and i.indkey[0] = c.conkey[1]
      )),
  0::bigint,
  'every_fk_indexed'
);

select is(
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private'
      and has_function_privilege('anon', p.oid, 'execute')
      and p.proname <> all (tests.anon_private_allowlist())),
  0::bigint,
  'anon_cannot_execute_private_except_allowlist'
);

select * from finish();
rollback;
