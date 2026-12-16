begin;
select plan(21);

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

-- Audit (Task 14): every public table carries the row-level capture trigger and the TRUNCATE trigger.
create function pg_temp.audited(rel regclass, fn text)
returns boolean language sql stable as $$
  select exists (select 1 from pg_trigger t join pg_proc p on p.oid = t.tgfoid
                  where t.tgrelid = rel and p.pronamespace::regnamespace::text = 'audit' and p.proname = fn
                    and not t.tgisinternal)
$$;

select is(
  (select array_agg(c.relname::text order by c.relname) from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
      and not pg_temp.audited(c.oid, 'capture')),
  null,
  'every_public_table_audited'
);

select is(
  (select array_agg(c.relname::text order by c.relname) from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
      and not pg_temp.audited(c.oid, 'capture_truncate')),
  null,
  'every_public_table_truncate_audited'
);

select ok(pg_temp.audited('private.scoring_sessions', 'capture')
          and pg_temp.audited('private.scoring_sessions', 'capture_truncate'),
  'private_scoring_sessions_audited');
select ok(pg_temp.audited('private.undone_balls', 'capture')
          and pg_temp.audited('private.undone_balls', 'capture_truncate'),
  'private_undone_balls_audited');
select ok(not pg_temp.audited('private.rate_limits', 'capture'), 'private_rate_limits_not_audited');

-- Every public RPC is a wrapper over a private.<name>_impl (so the write-RPC catalogue below is complete);
-- the functions named here are pure reads with no implementation function.
select is(
  (select array_agg(p.proname::text order by p.proname) from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname not in ('my_capabilities', 'enabled_modules', 'my_coached_teams', 'my_editable_players', 'list_guarded_players')
      and not exists (select 1 from pg_proc i
                       where i.pronamespace = 'private'::regnamespace and i.proname = p.proname || '_impl')),
  null,
  'every_public_rpc_has_private_impl'
);

-- Review Focus 5: every RPC implementation and every cron job attributes its writes.
select is(
  (select array_agg(p.proname::text order by p.proname) from pg_proc p
    where p.pronamespace = 'private'::regnamespace and p.proname like '%\_impl'
      and p.prosrc !~ '(begin_rpc\(|app\.source)'),
  null,
  'every_public_rpc_sets_source'
);

select is(
  (select array_agg(j.jobname order by j.jobname) from cron.job j where j.command !~ 'app\.source'),
  null,
  'every_cron_job_sets_source'
);

-- Review Focus 1: no anon-readable view selects players directly, and every anon-executable function
-- that builds a name from players.first_name/last_name applies the junior display rule.
select is(
  (select array_agg(c.relname::text order by c.relname) from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('v', 'm')
      and has_table_privilege('anon', c.oid, 'select')
      and pg_get_viewdef(c.oid) ~ '(public\.players\M|\mplayers\.(first|last)_name|\mfirst_name\M|\mlast_name\M)'),
  null,
  'no_anon_view_reads_player_names_directly'
);

select is(
  (select array_agg(p.proname::text order by p.proname) from pg_proc p
    where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
      and has_function_privilege('anon', p.oid, 'execute')
      and p.prosrc ~ '\m(first_name|last_name)\M'
      and p.prosrc !~ 'junior_display'),
  null,
  'anon_name_functions_apply_junior_rule'
);

-- Final review (13): RLS without a policy silently denies everything; every public table states its policies.
select is(
  (select array_agg(c.relname::text order by c.relname) from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
      and not exists (select 1 from pg_policy p where p.polrelid = c.oid)),
  null,
  'every_public_table_has_a_policy');

-- Final review (Important 1): scorer / user free text can carry junior names frozen at write time, so no
-- anon-readable column (table or view) may be in this free-text denylist. P2: render from structured data.
select is(
  (select array_agg(c.relname || '.' || a.attname order by c.relname, a.attname)
     from pg_attribute a join pg_class c on c.oid = a.attrelid
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm')
      and a.attnum > 0 and not a.attisdropped
      and has_column_privilege('anon', c.oid, a.attnum, 'select')
      and (a.attname in ('commentary', 'penalty_reason', 'end_reason', 'note', 'notes', 'message', 'body', 'reason')
           or a.attname like '%substitute\_name')),
  null,
  'no_anon_readable_free_text_columns');

-- App switch-over: the exact anon column sets of the live-scoring tables are pinned (adding a column to either
-- table must be a conscious decision about what anon may read).
create function pg_temp.anon_columns(tbl regclass) returns jsonb language sql stable as $f$
  select to_jsonb(array_agg(a.attname::text order by a.attname::text collate "C")) from pg_attribute a
   where a.attrelid = tbl and a.attnum > 0 and not a.attisdropped
     and has_column_privilege('anon', a.attrelid, a.attnum, 'select');
$f$;
select is(
  jsonb_build_object('innings', pg_temp.anon_columns('public.innings'), 'ball_events', pg_temp.anon_columns('public.ball_events')),
  jsonb_build_object(
    'innings', jsonb_build_array('batting_side', 'bonus_runs', 'created_at', 'id', 'innings_number', 'is_dls', 'match_id',
      'opening_bowler_id', 'opening_non_striker_id', 'opening_striker_id', 'status', 'target', 'total_overs_override',
      'updated_at'),
    'ball_events', jsonb_build_array('ball_in_over', 'batter_id', 'bowler_id', 'bowling_type', 'created_at',
      'decision_quality', 'dismissal_type', 'dismissed_player_id', 'execution_quality', 'extras_runs', 'extras_type',
      'fielder2_id', 'fielder_id', 'id', 'innings_id', 'is_boundary_four', 'is_boundary_six', 'is_non_delivery',
      'match_id', 'noball_runs_type', 'non_striker_id', 'over_number', 'penalty_to_fielding', 'pitch_length',
      'pitch_line', 'runs_off_bat', 'sequence_number', 'shot_type', 'wagon_x', 'wagon_y')),
  'anon_column_sets_pinned');

-- Review Focus 4: every write RPC is blocked while the club is suspended (allowlist in 000_setup).
update public.club_entitlements set billing_status = 'suspended';
select tests.make_persona('admin');
select tests.authenticate_as_persona('admin');
select is(tests.suspended_rpc_failures(), array[]::text[], 'suspended_blocks_all_write_rpcs');
select tests.clear_authentication();

select * from finish();
rollback;
