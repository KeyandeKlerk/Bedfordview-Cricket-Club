begin;
select plan(16);

-- anon_reads_club_settings
select tests.authenticate_as_anon();
select is((select count(*) from public.club_settings), 1::bigint, 'anon_reads_club_settings');
-- anon_cannot_read_entitlements
select throws_ok($$select * from public.club_entitlements$$, '42501', null, 'anon_cannot_read_entitlements');
select tests.clear_authentication();

-- authenticated_reads_entitlements
select tests.create_user('plain');
select tests.authenticate_as('plain');
select is((select count(*) from public.club_entitlements), 1::bigint, 'authenticated_reads_entitlements');
-- authenticated_cannot_update_entitlements
select throws_ok($$update public.club_entitlements set plan = 'x'$$, '42501', null, 'authenticated_cannot_update_entitlements');
select tests.clear_authentication();

-- service_role_updates_entitlements
select tests.authenticate_as_service_role();
update public.club_entitlements set plan = 'pro';
select is((select plan from public.club_entitlements), 'pro', 'service_role_updates_entitlements');
select tests.clear_authentication();

-- feature_enabled_true_when_key_true (and default-on when key absent)
update public.club_entitlements set features = '{"shop":true,"analytics":false}';
select ok(private.feature_enabled('shop'), 'feature_enabled_true_when_key_true');
select ok(not private.feature_enabled('analytics'), 'feature_enabled_false_when_key_false');

-- club_writable true for trial/active/past_due
update public.club_entitlements set billing_status = 'past_due';
select ok(private.club_writable(), 'club_writable_true_when_past_due');

-- assert_writable_raises_feature_disabled
update public.club_entitlements set features = '{"shop":false}', billing_status = 'active';
select tests.expect_error($$select private.assert_writable('shop')$$, 'FEATURE_DISABLED');
select lives_ok($$select private.assert_writable()$$, 'assert_writable_ok_when_active');

-- club_writable_false_when_suspended
update public.club_entitlements set billing_status = 'suspended';
select ok(not private.club_writable(), 'club_writable_false_when_suspended');
-- assert_writable_raises_club_suspended
select tests.expect_error($$select private.assert_writable()$$, 'CLUB_SUSPENDED');

-- cron suspends after grace
update public.club_entitlements set billing_status = 'past_due', grace_ends_at = now() - interval '1 day';
select isnt((select jobid from cron.job where jobname = 'billing-suspend-after-grace'), null, 'suspend_cron_registered');
select private.billing_suspend_after_grace();
select is((select billing_status from public.club_entitlements), 'suspended', 'cron_suspends_after_grace');

-- bootstrap_rejects_unknown_user
select throws_ok($$select private.bootstrap_club('{}', gen_random_uuid())$$, 'P0001', 'NOT_FOUND', 'bootstrap_rejects_unknown_user');

-- settings_logo_must_be_https
select throws_ok($$update public.club_settings set logo_url = 'javascript:x'$$, '23514', null, 'settings_logo_must_be_https');

select * from finish();
rollback;
