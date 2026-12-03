begin;
select plan(20);

select tests.make_persona('player');
select tests.make_persona('guardian');
select tests.make_persona('admin');
select tests.make_persona('other_player');

update public.player_private set phone = '0821234567', medical_notes = 'Asthma', emergency_contact_name = 'Kim'
 where player_id = tests.player_id('player');
insert into public.consents (subject_player_id, given_by_user_id, kind, version)
values (tests.player_id('player'), tests.user_id('player'), 'privacy_notice', '2026-12'),
       (tests.player_id('player'), tests.user_id('player'), 'photo', '2026-12');
select private.notify(tests.user_id('player'), 'test', 'Hello', '', '{}', 'popia:1');

-- Export: own profile, private details, consents, notifications; nothing about other members.
select tests.authenticate_as_persona('player');
create temp table ex as select public.export_my_data() as d;
select tests.clear_authentication();
select is((select d -> 'account' ->> 'email' from ex), tests.user_email(tests.user_id('player')), 'export_account_email');
select is((select jsonb_array_length(d -> 'players') from ex), 1, 'export_own_player');
select is((select d -> 'player_private' -> 0 ->> 'medical_notes' from ex), 'Asthma', 'export_private_details');
select is((select jsonb_array_length(d -> 'consents') from ex), 2, 'export_consents');
select is((select jsonb_array_length(d -> 'notifications') from ex), 1, 'export_notifications');
select ok((select d::text not like '%' || tests.player_id('other_player') || '%' from ex), 'export_has_no_other_members');

-- A guardian's export includes their dependant.
select tests.authenticate_as_persona('guardian');
select is((select jsonb_array_length(public.export_my_data() -> 'players')), 1, 'guardian_export_includes_dependant');
select tests.clear_authentication();

select tests.authenticate_as_anon();
select throws_ok($$select public.export_my_data()$$, '42501', null, 'anon_cannot_export');
select tests.clear_authentication();

-- Erasure step 1: private details cleared, profile archived, consents withdrawn.
select tests.authenticate_as_persona('player');
create temp table er as select public.prepare_my_erasure() as r;
select tests.clear_authentication();
select is((select (r ->> 'player_id')::uuid from er), tests.player_id('player'), 'erasure_returns_player');
select ok((select phone is null and medical_notes is null and emergency_contact_name is null
             from public.player_private where player_id = tests.player_id('player')), 'erasure_clears_private_details');
select ok((select not is_active and archived_at is not null from public.players where id = tests.player_id('player')),
  'erasure_archives_profile');
select is((select count(*) from public.consents where given_by_user_id = tests.user_id('player') and withdrawn_at is null),
  0::bigint, 'erasure_withdraws_consents');

-- The last admin cannot leave.
select tests.authenticate_as_persona('admin');
select tests.expect_error($$select public.prepare_my_erasure()$$, 'LAST_ADMIN');
select tests.clear_authentication();

-- Step 3 is the service role's alone; it pseudonymises the audit log (including notification_settings rows).
insert into public.notification_settings (user_id, email_notifications) values (tests.user_id('player'), false);
select tests.authenticate_as_persona('player');
select throws_ok(format('select public.erase_audit_subject(%L, null, null)', tests.user_id('player')), '42501', null,
  'members_cannot_pseudonymise');
select tests.clear_authentication();
select tests.authenticate_as_service_role();
select ok(public.erase_audit_subject(tests.user_id('player'), tests.player_id('player'),
  tests.user_email(tests.user_id('player'))) > 0, 'service_role_pseudonymises');
select tests.clear_authentication();
select is((select count(*) from audit.log l
            where strpos(l.record_id || coalesce(l.old_values::text, '') || coalesce(l.new_values::text, '')
                         || coalesce(l.actor_user_id::text, ''), tests.user_id('player')::text) > 0),
  0::bigint, 'no_audit_row_names_the_user');
select is((select count(*) from audit.log l where l.table_name = 'notification_settings' and l.new_values ->> 'user_id' is not null
             and l.new_values ->> 'user_id' = tests.user_id('player')::text), 0::bigint, 'notification_settings_pseudonymised');

-- Consents stay immutable, but the giver's account can be deleted (given_by_user_id → NULL).
insert into public.consents (subject_player_id, given_by_user_id, kind, version)
values (tests.player_id('other_player'), tests.user_id('other_player'), 'photo', '2026-12');
select tests.expect_error(format('update public.consents set given_by_user_id = %L where subject_player_id = %L',
  tests.user_id('admin'), tests.player_id('other_player')), 'INVALID_INPUT');
select lives_ok(format('delete from auth.users where id = %L', tests.user_id('other_player')), 'consent_giver_account_deletable');
select is((select given_by_user_id from public.consents where subject_player_id = tests.player_id('other_player')), null,
  'consent_kept_without_giver');

select * from finish();
rollback;
