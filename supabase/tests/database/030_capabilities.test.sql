begin;
select plan(34);

select tests.make_persona('scorer');
select tests.make_persona('coach');
select tests.make_persona('shop');
select tests.make_persona('admin');
select tests.make_persona('admin_without_mfa');
select tests.create_user('player');
select ok(tests.make_persona('scorer') = tests.user_id('scorer'), 'make_persona_idempotent');

-- scorer_is_not_shop (regression P1-2)
select tests.authenticate_as_persona('scorer');
select ok(not private.has_capability('shop'), 'scorer_is_not_shop');
select ok(private.has_capability('scorer'), 'scorer_is_scorer');
select ok(not private.has_capability('admin'), 'scorer_is_not_admin');
-- users_read_only_own_roles
select is((select count(*) from public.user_roles), 1::bigint, 'users_read_only_own_roles');
select is(public.my_capabilities(), array['scorer']::public.capability[], 'my_capabilities_scorer');

-- coach_is_not_scorer
select tests.authenticate_as_persona('coach');
select ok(not private.has_capability('scorer'), 'coach_is_not_scorer');
select ok(not private.has_capability('shop'), 'coach_is_not_shop');

-- admin_implies_all
select tests.authenticate_as_persona('admin');
select ok((select bool_and(private.has_capability(r)) from unnest(enum_range(null::public.capability)) r), 'admin_implies_all');
select is((select count(*) from public.user_roles), 5::bigint, 'admin_reads_all_roles');

-- anon has no capabilities
select tests.authenticate_as_anon();
select ok(not private.has_capability('coach'), 'anon_has_no_capability');
select tests.clear_authentication();

-- mfa_required_for_admin_when_flag_on
update public.club_settings set require_admin_mfa = true;
select tests.authenticate_as_persona('admin_without_mfa');
select ok(not private.has_capability('admin'), 'mfa_flag_on_admin_aal1_false');
select is(public.my_capabilities(), '{}'::public.capability[], 'mfa_flag_on_admin_aal1_implies_nothing');
select ok(private.my_roles() = array['admin']::public.capability[], 'my_roles_ignores_mfa');
select tests.authenticate_as_persona('admin');
select ok(private.has_capability('admin'), 'mfa_flag_on_admin_aal2_true');
select tests.authenticate_as_persona('shop');
select ok(private.has_capability('shop'), 'mfa_flag_on_shop_aal2_true');
select tests.authenticate_as('shop', 'aal1');
select ok(not private.has_capability('shop'), 'mfa_flag_on_shop_aal1_false');
select tests.authenticate_as_persona('coach');
select ok(private.has_capability('coach'), 'mfa_flag_on_coach_aal1_true');
select tests.clear_authentication();
update public.club_settings set require_admin_mfa = false;
select tests.authenticate_as('admin_without_mfa');
select ok(private.has_capability('admin'), 'mfa_flag_off_admin_aal1_true');

-- player_cannot_insert_user_roles / grant_role
select tests.authenticate_as('player');
select throws_ok(format($$insert into public.user_roles (user_id, role) values (%L, 'admin')$$, tests.user_id('player')), '42501', null, 'player_cannot_insert_user_roles');
select tests.expect_error(format($$select public.grant_role(%L, 'admin')$$, tests.user_id('player')), 'FORBIDDEN');

-- admin_grants_and_revokes_role
select tests.authenticate_as_persona('admin');
select lives_ok(format($$select public.grant_role(%L, 'scorer')$$, tests.user_id('player')), 'admin_grants_role');
select tests.authenticate_as('player');
select is(public.my_capabilities(), array['scorer']::public.capability[], 'granted_role_effective');
select tests.authenticate_as_persona('admin');
select public.revoke_role(tests.user_id('player'), 'scorer');
select is((select count(*) from public.user_roles where user_id = tests.user_id('player')), 0::bigint, 'admin_revokes_role');

-- cannot_revoke_last_admin (two admins exist; remove one, then the other fails)
select public.revoke_role(tests.user_id('admin_without_mfa'), 'admin');
select tests.expect_error(format($$select public.revoke_role(%L, 'admin')$$, tests.user_id('admin')), 'LAST_ADMIN');

-- has_capability_takes_no_user_arg
select hasnt_function('private', 'has_capability', array['uuid','text'], 'has_capability_takes_no_user_arg');

-- grant_role_blocked_when_suspended
select tests.clear_authentication();
update public.club_entitlements set billing_status = 'suspended';
select tests.authenticate_as_persona('admin');
select tests.expect_error(format($$select public.grant_role(%L, 'coach')$$, tests.user_id('player')), 'CLUB_SUSPENDED');
select tests.clear_authentication();
update public.club_entitlements set billing_status = 'active';

-- bootstrap_grants_admin
select tests.create_user('boot_admin');
select tests.authenticate_as_service_role();
select private.bootstrap_club('{}'::jsonb, tests.user_id('boot_admin'));
select tests.clear_authentication();
select is((select count(*) from public.user_roles where user_id = tests.user_id('boot_admin') and role = 'admin'), 1::bigint, 'bootstrap_grants_admin');

-- admin_writes_seasons
select tests.authenticate_as_persona('admin');
select lives_ok($$insert into public.seasons (name, start_date, end_date) values ('2026/27','2026-09-01','2027-04-30')$$, 'admin_writes_seasons');
select lives_ok($$insert into public.competitions (name, season_id) select 'League', id from public.seasons limit 1$$, 'admin_writes_competitions');
-- coach_cannot_write_competitions, coach_cannot_write_seasons
select tests.authenticate_as_persona('coach');
select throws_ok($$insert into public.competitions (name, season_id) select 'League 2', id from public.seasons limit 1$$, '42501', null, 'coach_cannot_write_competitions');
select throws_ok($$insert into public.seasons (name, start_date, end_date) values ('x','2027-09-01','2028-04-30')$$, '42501', null, 'coach_cannot_write_seasons');
select tests.authenticate_as_persona('scorer');
select throws_ok($$insert into public.grounds (name) values ('g')$$, '42501', null, 'scorer_cannot_write_grounds');

select matches(pg_get_functiondef('private.protect_last_admin()'::regprocedure), 'pg_advisory_xact_lock', 'protect_last_admin_takes_advisory_lock');

select * from finish();
rollback;
