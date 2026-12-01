begin;
select plan(5);

select tests.create_user('boot_user');

select tests.authenticate_as_service_role();
select lives_ok(
  format($$select private.bootstrap_club('{"name":"Test CC","order_ref_prefix":"TCC"}'::jsonb, %L)$$, tests.user_id('boot_user')),
  'service_role can bootstrap_club');
select tests.clear_authentication();

select is((select name from public.club_settings), 'Test CC', 'bootstrap_sets_name');
select ok(exists (select 1 from public.user_roles where user_id = tests.user_id('boot_user') and role = 'admin'),
  'bootstrap_grants_admin');
select ok(exists (select 1 from public.club_entitlements), 'entitlements_row_exists');

select tests.authenticate_as('boot_user');
select throws_ok(
  format($$select private.bootstrap_club('{"name":"Hijack"}'::jsonb, %L)$$, tests.user_id('boot_user')),
  '42501', null, 'authenticated_cannot_bootstrap');

select * from finish();
rollback;
