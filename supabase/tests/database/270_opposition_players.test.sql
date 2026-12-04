-- Opposition player lists (20261204001300 / 001400): a lasting list of players per opponent, staff-only.
begin;
select plan(16);

select tests.make_persona('scorer');
select tests.make_persona('coach');
select tests.make_persona('admin');
select tests.make_persona('player');

create temp table t (k text primary key, v uuid);
grant select, insert, update on t to anon, authenticated;
insert into t values ('m', tests.seed_upcoming_match(2));
insert into t select 'opp', opponent_id from public.matches where id = (select v from t where k = 'm');
create function pg_temp.v(key text) returns uuid language sql stable as $$ select v from t where k = key $$;
grant execute on function pg_temp.v(text) to anon, authenticated;
create function pg_temp.rows_affected(stmt text) returns bigint language plpgsql as $f$
declare n bigint; begin execute stmt; get diagnostics n = row_count; return n; end; $f$;
grant execute on function pg_temp.rows_affected(text) to public;
with x as (insert into public.opposition_players (opponent_id, name) values (pg_temp.v('opp'), 'John Smith') returning id)
insert into t select 'john', id from x;
with x as (insert into public.opposition_players (opponent_id, name) values (pg_temp.v('opp'), 'Jane Doe') returning id)
insert into t select 'jane', id from x;

select has_table('public', 'opposition_players', 'table_exists');

-- ── who can read ──
select tests.authenticate_as_persona('scorer');
select is((select count(*) from public.opposition_players where opponent_id = pg_temp.v('opp')), 2::bigint, 'scorer_reads_list');
select throws_ok($$insert into public.opposition_players (opponent_id, name) values (pg_temp.v('opp'), 'X')$$, '42501', null, 'scorer_cannot_insert_directly');
select tests.authenticate_as_persona('coach');
select is((select count(*) from public.opposition_players where opponent_id = pg_temp.v('opp')), 2::bigint, 'coach_reads_list');
select is(pg_temp.rows_affected($$update public.opposition_players set archived_at = now() where id = pg_temp.v('john')$$), 0::bigint, 'coach_cannot_archive');
select tests.authenticate_as_persona('player');
select is((select count(*) from public.opposition_players), 0::bigint, 'player_cannot_read_list');
select tests.authenticate_as_anon();
select throws_ok($$select count(*) from public.opposition_players$$, '42501', null, 'anon_cannot_read_list');
select tests.clear_authentication();

-- ── names ──
select throws_ok($$insert into public.opposition_players (opponent_id, name) values (pg_temp.v('opp'), 'JOHN SMITH')$$, '23505', null, 'active_name_unique_case_insensitive');

-- ── admin: archive, rename ──
select tests.authenticate_as_persona('admin');
select is((select count(*) from public.opposition_players where opponent_id = pg_temp.v('opp')), 2::bigint, 'admin_reads_list');
select lives_ok($$update public.opposition_players set archived_at = now() where id = pg_temp.v('jane')$$, 'admin_archives');
select tests.clear_authentication();
select lives_ok($$insert into public.opposition_players (opponent_id, name) values (pg_temp.v('opp'), 'Jane Doe')$$, 'archived_twin_allowed');
select tests.authenticate_as_persona('admin');
select lives_ok($$select public.rename_opposition_player(pg_temp.v('john'), 'Johnny Smith')$$, 'rename_by_admin');
select throws_ok($$select public.rename_opposition_player(pg_temp.v('john'), ' jane DOE')$$, 'P0001', 'DUPLICATE_NAME', 'rename_collision_duplicate_name');
select tests.authenticate_as_persona('coach');
select throws_ok($$select public.rename_opposition_player(pg_temp.v('john'), 'Coach Name')$$, 'P0001', 'FORBIDDEN', 'rename_by_coach_forbidden');
select tests.clear_authentication();
update public.club_entitlements set billing_status = 'suspended';
select tests.authenticate_as_persona('admin');
select throws_ok($$select public.rename_opposition_player(pg_temp.v('john'), 'Suspended Name')$$, 'P0001', 'CLUB_SUSPENDED', 'rename_suspended_club');
select tests.clear_authentication();
update public.club_entitlements set billing_status = 'trial';

-- ── match_players link is for opposition rows only ──
select throws_ok(format($$insert into public.match_players (match_id, side, player_id, opposition_player_id)
  values (%L, 'home', %L, %L)$$, pg_temp.v('m'), tests.squad_player(pg_temp.v('m'), 1), pg_temp.v('john')),
  '23514', null, 'match_players_opp_ref_only_for_opposition');

select * from finish();
rollback;
