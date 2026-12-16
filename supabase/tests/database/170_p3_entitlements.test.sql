begin;
select plan(7);

select tests.create_user('boot_admin');

-- P3-4: unknown feature names are refused with INVALID_INPUT, via bootstrap and via operator SQL.
select tests.expect_error(format($$select private.bootstrap_club('{"entitlements":{"features":{"analytcs":true}}}', %L)$$, tests.user_id('boot_admin')), 'INVALID_INPUT');
select tests.expect_error($$update public.club_entitlements set features = '{"shop":true,"bogus":false}'$$, 'INVALID_INPUT');
select tests.expect_error($$update public.club_entitlements set features = '["shop"]'$$, 'INVALID_INPUT');
select lives_ok($$update public.club_entitlements set features = '{"shop":true,"analytics":false,"juniors":true,"professional_scoring":false}'$$, 'known_features_accepted');
select is(private.known_features(), array['matches','scoring','professional_scoring', 'analytics', 'shop', 'memberships', 'juniors', 'team_management', 'media'], 'known_features_list');

-- The operator writes as service_role (no EXECUTE on private helpers): the check must still run.
select tests.authenticate_as_service_role();
select tests.expect_error($$update public.club_entitlements set features = '{"bogus":true}'$$, 'INVALID_INPUT');
select lives_ok($$update public.club_entitlements set features = '{"shop":false}'$$, 'service_role_known_feature_ok');
select tests.clear_authentication();

select * from finish();
rollback;
