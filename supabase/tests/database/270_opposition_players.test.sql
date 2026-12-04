-- Opposition player lists (20261204001300 / 001400): a lasting list of players per opponent, staff-only.
begin;
select plan(41);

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
with x as (insert into public.opposition_players (opponent_id, first_name, last_name) values (pg_temp.v('opp'), 'John', 'Smith') returning id)
insert into t select 'john', id from x;
with x as (insert into public.opposition_players (opponent_id, first_name, last_name) values (pg_temp.v('opp'), 'Jane', 'Doe') returning id)
insert into t select 'jane', id from x;

select has_table('public', 'opposition_players', 'table_exists');

-- ── who can read ──
select tests.authenticate_as_persona('scorer');
select is((select count(*) from public.opposition_players where opponent_id = pg_temp.v('opp')), 2::bigint, 'scorer_reads_list');
select throws_ok($$insert into public.opposition_players (opponent_id, first_name, last_name) values (pg_temp.v('opp'), 'X', 'Y')$$, '42501', null, 'scorer_cannot_insert_directly');
select tests.authenticate_as_persona('coach');
select is((select count(*) from public.opposition_players where opponent_id = pg_temp.v('opp')), 2::bigint, 'coach_reads_list');
select is(pg_temp.rows_affected($$update public.opposition_players set archived_at = now() where id = pg_temp.v('john')$$), 0::bigint, 'coach_cannot_archive');
select tests.authenticate_as_persona('player');
select is((select count(*) from public.opposition_players), 0::bigint, 'player_cannot_read_list');
select tests.authenticate_as_anon();
select throws_ok($$select count(*) from public.opposition_players$$, '42501', null, 'anon_cannot_read_list');
select tests.clear_authentication();

-- ── names ──
select throws_ok($$insert into public.opposition_players (opponent_id, first_name, last_name) values (pg_temp.v('opp'), 'JOHN', 'SMITH')$$, '23505', null, 'active_name_unique_case_insensitive');
select is((select name from public.opposition_players where id = pg_temp.v('john')), 'John Smith', 'name_is_first_and_surname');
select throws_ok($$insert into public.opposition_players (opponent_id, first_name, last_name) values (pg_temp.v('opp'), 'No', '')$$, '23514', null, 'surname_required');
select throws_ok($$insert into public.opposition_players (opponent_id, first_name, last_name) values (pg_temp.v('opp'), '', 'Solo')$$, '23514', null, 'first_name_required');

-- ── admin: archive, rename ──
select tests.authenticate_as_persona('admin');
select is((select count(*) from public.opposition_players where opponent_id = pg_temp.v('opp')), 2::bigint, 'admin_reads_list');
select lives_ok($$update public.opposition_players set archived_at = now() where id = pg_temp.v('jane')$$, 'admin_archives');
select tests.clear_authentication();
select lives_ok($$insert into public.opposition_players (opponent_id, first_name, last_name) values (pg_temp.v('opp'), 'Jane', 'Doe')$$, 'archived_twin_allowed');
select tests.authenticate_as_persona('admin');
select lives_ok($$select public.rename_opposition_player(pg_temp.v('john'), 'Johnny', 'Smith')$$, 'rename_by_admin');
select throws_ok($$select public.rename_opposition_player(pg_temp.v('john'), ' jane', 'DOE ')$$, 'P0001', 'DUPLICATE_NAME', 'rename_collision_duplicate_name');
select tests.authenticate_as_persona('coach');
select throws_ok($$select public.rename_opposition_player(pg_temp.v('john'), 'Coach', 'Name')$$, 'P0001', 'FORBIDDEN', 'rename_by_coach_forbidden');
select tests.clear_authentication();
update public.club_entitlements set billing_status = 'suspended';
select tests.authenticate_as_persona('admin');
select throws_ok($$select public.rename_opposition_player(pg_temp.v('john'), 'Suspended', 'Name')$$, 'P0001', 'CLUB_SUSPENDED', 'rename_suspended_club');
select tests.clear_authentication();
update public.club_entitlements set billing_status = 'trial';

-- ── match_players link is for opposition rows only ──
select throws_ok(format($$insert into public.match_players (match_id, side, player_id, opposition_player_id)
  values (%L, 'home', %L, %L)$$, pg_temp.v('m'), tests.squad_player(pg_temp.v('m'), 1), pg_temp.v('john')),
  '23514', null, 'match_players_opp_ref_only_for_opposition');

-- ══ write_xi links opposition XIs to the list (20261204001400) ══════════════════════════════════════
-- m1, m2: same opponent ('opp'); mb: another opponent; m3: fresh match, no XI. 2 a side.
with x as (
  insert into public.matches (season_id, competition_id, opponent_id, match_date, xi_size)
  select season_id, competition_id, opponent_id, now() + interval '3 days', xi_size from public.matches where id = pg_temp.v('m')
  returning id)
insert into t select 'm2', id from x;
insert into t values ('mb', tests.seed_upcoming_match(2)), ('m3', tests.seed_upcoming_match(2));
insert into t select 'oppb', opponent_id from public.matches where id = pg_temp.v('mb');
insert into t values ('s1', gen_random_uuid()), ('s2', gen_random_uuid()), ('sb', gen_random_uuid());
-- Opposition side payload from entries (each an object with name and/or opposition_player_id); 1st captain, 2nd keeper.
create function pg_temp.opp(variadic e jsonb[]) returns jsonb language sql stable as $f$
  select jsonb_agg(x.v || jsonb_build_object('is_captain', x.i = 1, 'is_keeper', x.i = 2, 'batting_order', x.i) order by x.i)
    from unnest(e) with ordinality x(v, i) $f$;
create function pg_temp.entry(opponent uuid, nm text) returns uuid language sql stable security definer as $f$
  select id from public.opposition_players where opponent_id = opponent and name = nm $f$;
create function pg_temp.entries(opponent uuid) returns bigint language sql stable security definer as $f$
  select count(*) from public.opposition_players where opponent_id = opponent $f$;
grant execute on function pg_temp.opp(jsonb[]), pg_temp.entry(uuid, text), pg_temp.entries(uuid) to public;
-- Tidy the list for these cases: Task-1 rows renamed/archived above are removed.
delete from public.opposition_players where opponent_id = pg_temp.v('opp');

select tests.authenticate_as_persona('scorer');
select public.acquire_scoring_lock(pg_temp.v('m'), pg_temp.v('s1'));
select lives_ok(format($$select public.start_match(%L, %L, %L, 'home', 'bat')$$, pg_temp.v('m'),
  tests.xi_json(pg_temp.v('m'), true), pg_temp.opp('{"first_name": "Ann", "last_name": "Lee"}', '{"first_name": "Bob", "last_name": "Ray"}')), 'start_with_names');
select is((select count(*) from public.opposition_players where opponent_id = pg_temp.v('opp') and first_match_id = pg_temp.v('m')),
  2::bigint, 'names_create_entries');
select is((select count(*) from public.match_players where match_id = pg_temp.v('m') and side = 'away' and opposition_player_id is not null),
  2::bigint, 'opposition_rows_linked');
select is((select count(*) from public.match_players where match_id = pg_temp.v('m') and side = 'home'
            and player_id is not null and opposition_player_id is null), 2::bigint, 'club_side_unchanged');

select public.acquire_scoring_lock(pg_temp.v('m2'), pg_temp.v('s2'));
select lives_ok(format($$select public.start_match(%L, %L, %L, 'home', 'bat')$$, pg_temp.v('m2'),
  tests.xi_json(pg_temp.v('m'), true),
  pg_temp.opp('{"name": " ANN lee "}', jsonb_build_object('opposition_player_id', pg_temp.entry(pg_temp.v('opp'), 'Bob Ray'), 'name', 'Zed Zed'))),
  'second_match_starts');
select is((select display_name from public.match_players where match_id = pg_temp.v('m2') and opposition_player_id = pg_temp.entry(pg_temp.v('opp'), 'Ann Lee')),
  'Ann Lee', 'second_match_reuses_by_name_case_insensitive');
select is((select display_name from public.match_players where match_id = pg_temp.v('m2') and opposition_player_id = pg_temp.entry(pg_temp.v('opp'), 'Bob Ray')),
  'Bob Ray', 'id_links_entry');
select is(pg_temp.entries(pg_temp.v('opp')), 2::bigint, 'no_new_entries_on_reuse');

select public.acquire_scoring_lock(pg_temp.v('mb'), pg_temp.v('sb'));
select lives_ok(format($$select public.start_match(%L, %L, %L, 'home', 'bat')$$, pg_temp.v('mb'),
  tests.xi_json(pg_temp.v('mb'), true),
  pg_temp.opp(jsonb_build_object('opposition_player_id', pg_temp.entry(pg_temp.v('opp'), 'Ann Lee'), 'first_name', 'Dan', 'last_name', 'Poe'), '{"name": "Eve Kim"}')),
  'other_opponent_start');
select ok(pg_temp.entry(pg_temp.v('oppb'), 'Dan Poe') is not null
          and not exists (select 1 from public.match_players where match_id = pg_temp.v('mb') and opposition_player_id = pg_temp.entry(pg_temp.v('opp'), 'Ann Lee')),
  'other_opponent_id_falls_back_to_name');
select is((select first_name || '|' || last_name from public.opposition_players where opponent_id = pg_temp.v('oppb') and name = 'Eve Kim'),
  'Eve|Kim', 'legacy_name_splits_on_last_space');
select tests.clear_authentication();

update public.opposition_players set archived_at = now() where id = pg_temp.entry(pg_temp.v('opp'), 'Bob Ray');
select tests.authenticate_as_persona('scorer');
select lives_ok(format($$select public.amend_match_setup(%L, %L, %L)$$, pg_temp.v('m2'), tests.xi_json(pg_temp.v('m'), true),
  pg_temp.opp(jsonb_build_object('opposition_player_id', pg_temp.entry(pg_temp.v('opp'), 'Bob Ray'), 'first_name', 'Bob', 'last_name', 'Ray'), '{"first_name": "Ann", "last_name": "Lee"}')),
  'amend_with_archived_id');
select ok((select archived_at is null from public.opposition_players where id = pg_temp.entry(pg_temp.v('opp'), 'Bob Ray'))
          and exists (select 1 from public.match_players where match_id = pg_temp.v('m2') and opposition_player_id = pg_temp.entry(pg_temp.v('opp'), 'Bob Ray')),
  'archived_id_falls_back_and_unarchives');
select throws_ok(format($$select public.amend_match_setup(%L, %L, %L)$$, pg_temp.v('m2'), tests.xi_json(pg_temp.v('m'), true),
  pg_temp.opp('{"first_name": "Ann", "last_name": "Lee"}', '{"name": "Prince"}')),
  'P0001', 'INVALID_INPUT', 'first_and_surname_required_in_xi');
select throws_ok(format($$select public.amend_match_setup(%L, %L, %L)$$, pg_temp.v('m2'), tests.xi_json(pg_temp.v('m'), true),
  pg_temp.opp(jsonb_build_object('opposition_player_id', gen_random_uuid()), '{"first_name": "Ann", "last_name": "Lee"}')),
  'P0001', 'INVALID_INPUT', 'unknown_id_without_name_invalid');
select throws_ok(format($$select public.amend_match_setup(%L, %L, %L)$$, pg_temp.v('m2'), tests.xi_json(pg_temp.v('m'), true),
  pg_temp.opp('{"first_name": "John", "last_name": "Smith"}', '{"name": "john smith "}')),
  'P0001', 'INVALID_INPUT', 'same_person_twice_invalid');

-- m1 amended: Bob dropped (still used by m2), a typo added, then the typo corrected.
select lives_ok(format($$select public.amend_match_setup(%L, %L, %L)$$, pg_temp.v('m'), tests.xi_json(pg_temp.v('m'), true),
  pg_temp.opp('{"first_name": "Ann", "last_name": "Lee"}', '{"first_name": "Typo", "last_name": "Nme"}')), 'amend_with_typo');
select ok(pg_temp.entry(pg_temp.v('opp'), 'Bob Ray') is not null, 'amend_keeps_entry_used_elsewhere');
select lives_ok(format($$select public.amend_match_setup(%L, %L, %L)$$, pg_temp.v('m'), tests.xi_json(pg_temp.v('m'), true),
  pg_temp.opp('{"first_name": "Ann", "last_name": "Lee"}', '{"first_name": "Typo", "last_name": "Name"}')), 'amend_fixing_typo');
select ok(pg_temp.entry(pg_temp.v('opp'), 'Typo Nme') is null and pg_temp.entry(pg_temp.v('opp'), 'Typo Name') is not null,
  'amend_removes_own_orphans');
select tests.clear_authentication();

-- ── the opponent is fixed once the opposition XI is entered ──
select throws_ok(format($$update public.matches set opponent_id = %L where id = %L$$, pg_temp.v('oppb'), pg_temp.v('m')),
  'P0001', 'INVALID_INPUT', 'opponent_change_refused_once_linked');
select lives_ok(format($$update public.matches set opponent_id = %L where id = %L$$, pg_temp.v('oppb'), pg_temp.v('m3')),
  'opponent_change_allowed_before_xi');

select * from finish();
rollback;
