-- Launch cleanup (20261204000400): substitutes never bat or bowl; run-out second fielder credited; bounded rate-limit key.
begin;
select plan(6);

create temp table t (k text primary key, v uuid);
insert into t values ('m', tests.seed_match());
create function pg_temp.mp(side text, n int) returns uuid language sql stable
  as $$ select tests.match_player_id((select v from t where k = 'm'), side::public.team_side, n) $$;
create function pg_temp.ball_where_fielder(n int) returns uuid language sql stable
  as $$ select id from public.ball_events where fielder_id = pg_temp.mp('home', n) $$;

-- Substitutes (Law 24): field, but never bat or bowl.
update public.match_players set is_substitute = true where id in (pg_temp.mp('home', 10), pg_temp.mp('away', 9));
select tests.expect_error(format('update public.ball_events set bowler_id = %L where id = (select min(id::text)::uuid from public.ball_events where bowler_id = %L)',
  pg_temp.mp('home', 10), pg_temp.mp('home', 11)), 'INVALID_BALL');
select tests.expect_error(format('update public.ball_events set batter_id = %L where id = (select min(id::text)::uuid from public.ball_events where batter_id = %L)',
  pg_temp.mp('away', 9), pg_temp.mp('away', 4)), 'INVALID_BALL');
select lives_ok(format('update public.ball_events set fielder_id = %L where id = %L', pg_temp.mp('home', 10), pg_temp.ball_where_fielder(5)),
  'substitute_may_field');

-- A run out credits both fielders (once each, even if the same player is named twice).
select is((select coalesce(sum(run_outs), 0) from public.season_fielding_stats
            where player_id = tests.squad_player((select v from t where k = 'm'), 6))::int, 0, 'no_run_out_before');
update public.ball_events set dismissal_type = 'run_out', fielder_id = pg_temp.mp('home', 7), fielder2_id = pg_temp.mp('home', 6)
 where id = pg_temp.ball_where_fielder(11);
select is((select array_agg(run_outs order by player_id) from public.season_fielding_stats
            where player_id in (tests.squad_player((select v from t where k = 'm'), 6), tests.squad_player((select v from t where k = 'm'), 7))),
  array[1, 1], 'run_out_credits_both_fielders');

-- A long spoofed client IP header does not grow the key without bound.
select set_config('request.headers', json_build_object('x-client-ip', repeat('9', 5000))::text, true);
select private.check_rate_limit('cleanup_test', 5, interval '1 hour');
select ok((select max(length(key)) from private.rate_limits where key like 'cleanup_test:%') <= 100, 'rate_limit_key_bounded');

select * from finish();
rollback;
