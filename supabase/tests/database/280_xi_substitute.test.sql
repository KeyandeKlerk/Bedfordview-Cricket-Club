-- A 12th man (20261204001500): each side may name one substitute with its XI. A substitute fields (catches, run outs)
-- but never bats or bowls (existing rules), is not counted in the XI, and cannot be captain or wicket-keeper.
begin;
select plan(11);

select tests.make_persona('scorer');
create temp table t (k text primary key, v uuid);
grant select on t to anon, authenticated;
insert into t values ('m', tests.seed_upcoming_match(2)), ('s', gen_random_uuid());
create function pg_temp.v(key text) returns uuid language sql stable as $$ select v from t where k = key $$;
grant execute on function pg_temp.v(text) to anon, authenticated;

-- Our side: the 2-a-side XI plus extra entries (appended to "players").
create function pg_temp.ours(extra jsonb default '[]') returns jsonb language sql stable as $f$
  select jsonb_set(x, '{players}', (x -> 'players') || extra)
    from tests.xi_json(pg_temp.v('m'), true) x $f$;
-- Their side: two named players (1st captain, 2nd keeper) plus extra entries.
create function pg_temp.theirs(extra jsonb default '[]') returns jsonb language sql stable as $f$
  select '[{"first_name": "Ann", "last_name": "Lee", "is_captain": true, "is_keeper": false, "batting_order": 1},
           {"first_name": "Bob", "last_name": "Ray", "is_captain": false, "is_keeper": true, "batting_order": 2}]'::jsonb
         || extra $f$;
create function pg_temp.sub(n int) returns jsonb language sql stable security definer as $f$
  select jsonb_build_object('player_id', tests.squad_player(pg_temp.v('m'), n), 'is_substitute', true) $f$;
grant execute on function pg_temp.ours(jsonb), pg_temp.theirs(jsonb), pg_temp.sub(int) to public;

select tests.authenticate_as_persona('scorer');
select public.acquire_scoring_lock(pg_temp.v('m'), pg_temp.v('s'));

-- ── refused ──
select throws_ok(format($$select public.start_match(%L, %L, %L, 'home', 'bat')$$, pg_temp.v('m'),
  pg_temp.ours(jsonb_build_array(pg_temp.sub(3), pg_temp.sub(4))), pg_temp.theirs()), 'P0001', 'INVALID_INPUT', 'two_substitutes_refused');
select throws_ok(format($$select public.start_match(%L, %L, %L, 'home', 'bat')$$, pg_temp.v('m'),
  pg_temp.ours(jsonb_build_array(pg_temp.sub(3) || '{"is_captain": true}')), pg_temp.theirs()), 'P0001', 'INVALID_INPUT', 'substitute_captain_refused');
select throws_ok(format($$select public.start_match(%L, %L, %L, 'home', 'bat')$$, pg_temp.v('m'),
  pg_temp.ours(), pg_temp.theirs(jsonb_build_array('{"first_name": "Cal", "last_name": "Moe", "is_substitute": true, "is_keeper": true}'::jsonb))),
  'P0001', 'INVALID_INPUT', 'substitute_keeper_refused');
select throws_ok(format($$select public.start_match(%L, %L, %L, 'home', 'bat')$$, pg_temp.v('m'),
  pg_temp.ours(jsonb_build_array(pg_temp.sub(1))), pg_temp.theirs()), 'P0001', 'INVALID_INPUT', 'substitute_also_in_xi_refused');
select throws_ok(format($$select public.start_match(%L, %L, %L, 'home', 'bat')$$, pg_temp.v('m'),
  pg_temp.ours(jsonb_build_array(pg_temp.sub(3) || '{"is_substitute": "yes"}')), pg_temp.theirs()), 'P0001', 'INVALID_INPUT', 'malformed_flag_refused');

-- ── accepted: a 12th man each side, not counted in the XI ──
select lives_ok(format($$select public.start_match(%L, %L, %L, 'home', 'bat')$$, pg_temp.v('m'),
  pg_temp.ours(jsonb_build_array(pg_temp.sub(3) || '{"batting_order": 3}')),
  pg_temp.theirs(jsonb_build_array('{"first_name": "Cal", "last_name": "Moe", "is_substitute": true}'::jsonb))), 'xi_plus_twelfth_man_starts');
select is((select count(*) from public.match_players where match_id = pg_temp.v('m') and side = 'home' and not is_substitute),
  2::bigint, 'home_xi_counted_without_sub');
select is((select batting_order from public.match_players where match_id = pg_temp.v('m') and side = 'home' and is_substitute),
  null::int, 'substitute_has_no_batting_order');
select is((select display_name from public.match_players where match_id = pg_temp.v('m') and side = 'away' and is_substitute),
  'Cal Moe', 'opposition_twelfth_man_saved');
select ok((select opposition_player_id is not null from public.match_players where match_id = pg_temp.v('m') and side = 'away' and is_substitute),
  'opposition_twelfth_man_on_the_list');

-- ── amend can drop the 12th man ──
select lives_ok(format($$select public.amend_match_setup(%L, %L, %L)$$, pg_temp.v('m'), tests.xi_json(pg_temp.v('m'), true), pg_temp.theirs()),
  'amend_drops_twelfth_man');

select tests.clear_authentication();
select * from finish();
rollback;
