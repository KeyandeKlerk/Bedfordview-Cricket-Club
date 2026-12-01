begin;
select plan(38);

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
update public.club_entitlements set billing_status = 'past_due', grace_ends_at = now() + interval '7 days';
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

-- scoring mode default / check
select is((select default_scoring_mode from public.club_settings), 'club', 'scoring_mode_default_is_club');
select lives_ok($$update public.club_settings set default_scoring_mode = 'club'$$, 'scoring_mode_club_accepted');
select throws_ok($$update public.club_settings set default_scoring_mode = 'basic'$$, '23514', null, 'scoring_mode_basic_rejected');

-- cron command sets app.source
select ok((select command ~ 'app\.source' from cron.job where jobname = 'billing-suspend-after-grace'), 'cron_command_sets_app_source');

-- suspension function edge cases
-- Final review (8): past_due must carry a grace end (else the suspend cron would never fire).
select throws_ok($$update public.club_entitlements set billing_status = 'past_due', grace_ends_at = null$$,
  '23514', null, 'past_due_requires_grace_ends_at');
update public.club_entitlements set billing_status = 'past_due', grace_ends_at = now() + interval '1 day';
select private.billing_suspend_after_grace();
select is((select billing_status from public.club_entitlements), 'past_due', 'future_grace_left_alone');
update public.club_entitlements set billing_status = 'suspended', grace_ends_at = null;
select private.billing_suspend_after_grace();
select is((select billing_status from public.club_entitlements), 'suspended', 'suspended_stays_suspended');

-- Final review (7): bootstrap settings are strict; unknown keys and type errors are INVALID_INPUT.
select tests.create_user('boot_admin');
select tests.expect_error(format($$select private.bootstrap_club('{"require_admin_mfa_":true}', %L)$$, tests.user_id('boot_admin')), 'INVALID_INPUT');
select tests.expect_error(format($$select private.bootstrap_club('{"require_admin_mfa":"yes"}', %L)$$, tests.user_id('boot_admin')), 'INVALID_INPUT');
select tests.expect_error(format($$select private.bootstrap_club('{"default_xi_size":"eleven"}', %L)$$, tests.user_id('boot_admin')), 'INVALID_INPUT');
select tests.expect_error(format($$select private.bootstrap_club('{"order_ref_prefix":"bad prefix"}', %L)$$, tests.user_id('boot_admin')), 'INVALID_INPUT');
select tests.expect_error(format($$select private.bootstrap_club('{"name":null}', %L)$$, tests.user_id('boot_admin')), 'INVALID_INPUT');
-- Final review (11): the retention floor holds through bootstrap and direct writes.
select tests.expect_error(format($$select private.bootstrap_club('{"audit_retention_years":{"commerce":5,"default":2}}', %L)$$, tests.user_id('boot_admin')), 'INVALID_INPUT');
select throws_ok($$update public.club_settings set audit_retention_years = '{"commerce":7}'$$, '23514', null, 'retention_requires_default_key');
select throws_ok($$update public.club_settings set audit_retention_years = '{"commerce":"7","default":2}'$$, '23514', null, 'retention_commerce_must_be_number');
select throws_ok($$update public.club_settings set audit_retention_years = '{"commerce":7,"default":0}'$$, '23514', null, 'retention_default_at_least_one');
select lives_ok($$update public.club_settings set audit_retention_years = '{"commerce":10,"default":3}'$$, 'retention_valid_value_accepted');

-- bootstrap not executable by anon/authenticated
select tests.authenticate_as_anon();
select throws_ok($$select private.bootstrap_club('{}', gen_random_uuid())$$, '42501', null, 'anon_cannot_bootstrap');
select tests.clear_authentication();
select tests.authenticate_as('plain');
select throws_ok($$select private.bootstrap_club('{}', gen_random_uuid())$$, '42501', null, 'authenticated_cannot_bootstrap');
select tests.clear_authentication();

-- anon column grants
select tests.authenticate_as_anon();
select throws_ok($$select * from public.club_settings$$, '42501', null, 'anon_select_star_denied');
select lives_ok($$select name, short_name, junior_display from public.club_settings$$, 'anon_allowed_columns_ok');
select throws_ok($$select bank_account_number from public.club_settings$$, '42501', null, 'anon_cannot_read_bank');
select tests.clear_authentication();

select * from finish();
rollback;
