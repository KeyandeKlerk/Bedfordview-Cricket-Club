begin;
select plan(8);

select tests.create_user('demo_user');
select tests.make_persona('admin');

-- Not a demo: the reset refuses and nothing is touched.
select tests.expect_error($$select private.reset_demo()$$, 'FORBIDDEN');
select ok((select count(*) from auth.users) > 0, 'non_demo_users_untouched');

-- Nobody but the database owner can run it.
select tests.authenticate_as_service_role();
select throws_ok($$select private.reset_demo()$$, '42501', null, 'service_role_cannot_reset');
select tests.clear_authentication();
select tests.authenticate_as_persona('admin');
select throws_ok($$select private.reset_demo()$$, '42501', null, 'admin_cannot_reset');
select tests.clear_authentication();

-- Demo: club data and users are wiped; settings and entitlements stay.
insert into public.seasons (name, start_date, end_date, is_active) values ('Demo', '2026-09-01', '2027-03-31', true);
update public.club_entitlements set is_demo = true;
select lives_ok($$select private.reset_demo()$$, 'demo_reset_runs');
select is((select count(*)::int from public.seasons), 0, 'club_data_wiped');
select is((select count(*)::int from auth.users), 0, 'demo_users_wiped');
select is((select count(*)::int from public.club_settings) + (select count(*)::int from public.club_entitlements), 2, 'settings_and_entitlements_kept');

select * from finish();
rollback;
