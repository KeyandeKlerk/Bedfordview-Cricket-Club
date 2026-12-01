begin;
select plan(14);

select has_schema('private', 'private schema exists');
select has_schema('audit', 'audit schema exists');
select has_enum('public', 'capability', 'capability enum exists');
select enum_has_labels('public', 'capability', array['admin','coach','scorer','shop']);
select enum_has_labels('public', 'match_status',
  array['upcoming','in_progress','innings_break','completed','abandoned','cancelled']);
select enum_has_labels('public', 'dismissal_type',
  array['bowled','caught','lbw','run_out','stumped','hit_wicket','handled_ball',
        'obstructing_field','timed_out','retired_hurt','retired_out']);
select has_function('private', 'begin_rpc', array['text'], 'begin_rpc exists');

-- rate_limit_blocks_after_max
select tests.set_client_ip('10.0.0.1');
select lives_ok($$select private.check_rate_limit('t', 2, '1 minute')$$, 'rate limit call 1');
select lives_ok($$select private.check_rate_limit('t', 2, '1 minute')$$, 'rate limit call 2');
select tests.expect_error($$select private.check_rate_limit('t', 2, '1 minute')$$, 'RATE_LIMITED');

-- rate_limit_keys_by_ip
select tests.set_client_ip('10.0.0.2');
select lives_ok($$select private.check_rate_limit('t', 2, '1 minute')$$, 'different IP gets fresh budget');

-- begin_rpc sets app.source
select private.begin_rpc('demo');
select is(current_setting('app.source'), 'rpc:demo', 'begin_rpc sets app.source');

-- anon_has_no_default_table_privs
create table public.zz_probe (id int);
select ok(not has_table_privilege('anon', 'public.zz_probe', 'select'), 'anon has no default table privs');
select ok(not has_table_privilege('authenticated', 'public.zz_probe', 'select'), 'authenticated has no default table privs');

select * from finish();
rollback;
