-- P4-15: age groups from DOB (bands, cutoff boundaries, null DOB, no leakage), safeguarding register (role matrix,
-- status, validation, suspension), reminder cron idempotency, POPIA export/erasure.
begin;
select plan(52);

select tests.make_persona('player');
select tests.make_persona('guardian');
select tests.make_persona('coach');
select tests.make_persona('admin');

create temp table t (k text primary key, v text);
grant select, insert, update on t to anon, authenticated;
create function pg_temp.tv(k text) returns uuid language sql stable as $$ select v::uuid from t where t.k = tv.k $$;
grant execute on all functions in schema pg_temp to anon, authenticated;

-- ══ Pure derivation ════════════════════════════════════════════════════════════════════════════════
select is(private.age_group(date '2014-09-02', date '2023-09-01', (select age_bands from public.club_settings)), 'U9', 'turns_9_the_day_after_cutoff_is_still_U9');
select is(private.age_group(date '2014-09-01', date '2023-09-01', (select age_bands from public.club_settings)), 'U11', 'turns_9_on_the_cutoff_is_U11');
select is(private.age_group(date '2004-09-01', date '2023-09-01', (select age_bands from public.club_settings)), 'Senior', 'turns_19_on_cutoff_is_senior');
select is(private.age_group(date '2004-09-02', date '2023-09-01', (select age_bands from public.club_settings)), 'U19', 'one_day_younger_is_U19');
select is(private.age_group(date '2030-01-01', date '2023-09-01', (select age_bands from public.club_settings)), 'U9', 'born_after_cutoff_is_youngest');
select is(private.age_group(null, date '2023-09-01', (select age_bands from public.club_settings)), null, 'null_dob_has_no_group');
select is(private.age_group(date '2008-02-29', date '2023-09-01', (select age_bands from public.club_settings)), 'U17', 'leap_day_birth_is_15');
select is(private.age_group_rank('U13', (select age_bands from public.club_settings)), 2, 'rank_of_U13');
select is(private.age_group_rank('Senior', (select age_bands from public.club_settings)), 6, 'rank_of_senior_is_band_count');
select is(private.age_group_rank('U99', (select age_bands from public.club_settings)), null, 'unknown_label_has_no_rank');
select is(private.age_cutoff(date '2026-10-01', 9, 1), date '2026-09-01', 'cutoff_before_season_start_same_year');
select is(private.age_cutoff(date '2026-08-15', 9, 1), date '2025-09-01', 'cutoff_after_season_start_uses_previous_year');
select is(private.age_cutoff(date '2026-10-01', 1, 1), date '2026-01-01', 'cutoff_one_january');

-- ══ Settings validation ════════════════════════════════════════════════════════════════════════════
select throws_ok($$update public.club_settings set age_bands = '[{"label":"U13","under":13},{"label":"U11","under":11}]'$$, '23514', null, 'bands_must_ascend');
select throws_ok($$update public.club_settings set age_bands = '[{"label":"Senior","under":13}]'$$, '23514', null, 'senior_label_reserved');
select throws_ok($$update public.club_settings set safeguarding_required_types = array['bogus']$$, '23514', null, 'unknown_required_type_rejected');
select throws_ok($$update public.club_settings set age_cutoff_day = 31$$, '23514', null, 'cutoff_day_bounded');

-- ══ The view: group without DOB, scoped like player_private ════════════════════════════════════════
update public.player_private set date_of_birth = date '2015-03-03' where player_id = tests.player_id('junior');
update public.player_private set date_of_birth = date '1990-01-01' where player_id = tests.player_id('player');
select tests.authenticate_as_persona('coach');
select ok((select age_group from public.player_age_groups where player_id = tests.player_id('junior')) in ('U11','U13'), 'coach_sees_junior_age_group');
select is((select flag_mismatch from public.player_age_groups where player_id = tests.player_id('junior')), false, 'junior_flag_matches_dob');
select is((select age_group from public.player_age_groups where player_id = tests.player_id('player')), 'Senior', 'adult_is_senior');
select is((select count(*)::int from information_schema.columns where table_name = 'player_age_groups' and column_name ilike '%birth%'), 0, 'view_has_no_dob_column');
select tests.authenticate_as_persona('guardian');
select is((select count(*)::int from public.player_age_groups), 1, 'guardian_sees_only_their_child');
select tests.authenticate_as_anon();
select throws_ok($$select * from public.player_age_groups$$, '42501', null, 'anon_cannot_read_age_groups');
select throws_ok($$select age_bands from public.club_settings$$, '42501', null, 'anon_cannot_read_bands');
select tests.clear_authentication();

-- competition age group must be a known band
insert into public.seasons (name, start_date, end_date, is_active) values ('S', '2026-10-01', '2027-04-30', true);
insert into public.competitions (name, season_id, category) select 'Comp', id, 'junior' from public.seasons limit 1;
select throws_ok($$update public.competitions set age_group = 'U99'$$, 'P0001', 'INVALID_INPUT', 'unknown_band_rejected');
select lives_ok($$update public.competitions set age_group = 'U13'$$, 'competition_takes_a_known_band');
-- A band later removed from the settings: the competition keeps it and its other fields stay editable.
create temp table saved_bands on commit drop as select age_bands from public.club_settings;
update public.club_settings set age_bands = '[{"label":"U12","under":12}]';
select lives_ok($$update public.competitions set name = 'Renamed', age_group = 'U13' where age_group = 'U13'$$, 'unchanged_stale_band_does_not_block_an_edit');
select throws_ok($$update public.competitions set age_group = 'U15' where age_group = 'U13'$$, 'P0001', 'INVALID_INPUT', 'changing_to_a_removed_band_is_rejected');
update public.club_settings set age_bands = (select b.age_bands from saved_bands b);

-- ══ Safeguarding: role matrix ══════════════════════════════════════════════════════════════════════
select tests.authenticate_as_anon();
select throws_ok($$select public.list_safeguarding_overview()$$, '42501', null, 'anon_cannot_list');
select tests.authenticate_as_persona('coach');
select tests.expect_error($$select public.list_safeguarding_overview()$$, 'FORBIDDEN');
select tests.expect_error(format($$select public.save_safeguarding_check(null, '%s', null, 'nrso', null, current_date, null, null)$$, tests.user_id('coach')), 'FORBIDDEN');
select tests.authenticate_as_persona('admin');
select tests.expect_error(format($$select public.save_safeguarding_check(null, '%s', 'Vol', 'nrso', null, current_date, null, null)$$, tests.user_id('coach')), 'INVALID_INPUT');
select tests.expect_error($$select public.save_safeguarding_check(null, null, null, 'nrso', null, current_date, null, null)$$, 'INVALID_INPUT');
select tests.expect_error(format($$select public.save_safeguarding_check(null, '%s', null, 'bogus', null, current_date, null, null)$$, tests.user_id('coach')), 'INVALID_INPUT');
select tests.expect_error(format($$select public.save_safeguarding_check(null, '%s', null, 'nrso', null, current_date, current_date - 1, null)$$, tests.user_id('coach')), 'INVALID_INPUT');
insert into t select 'nrso', public.save_safeguarding_check(null, tests.user_id('coach'), null, 'nrso', 'N-1', current_date - 100, current_date + 20, null)::text;
insert into t select 'pcc', public.save_safeguarding_check(null, tests.user_id('coach'), null, 'police_clearance', 'P-1', current_date - 10, null, null)::text;
insert into t select 'vol', public.save_safeguarding_check(null, null, 'Vic Volunteer', 'first_aid', null, current_date - 400, current_date - 5, null)::text;
select is((select jsonb_array_length(public.list_safeguarding_overview())), (select count(*)::int + 1 from public.user_roles where role = 'coach'), 'overview_lists_coaches_and_volunteer');
select is((select e ->> 'status' from jsonb_array_elements(public.list_safeguarding_overview()) e where e ->> 'volunteer_name' = 'Vic Volunteer'), 'expired', 'expired_volunteer');
select is((select e ->> 'status' from jsonb_array_elements(public.list_safeguarding_overview()) e where e ->> 'subject_user_id' = tests.user_id('coach')::text), 'missing', 'coach_missing_cpr');
select tests.authenticate_as_persona('coach');
select is(public.my_safeguarding_status() ->> 'status', 'missing', 'coach_sees_own_status');
select is(public.my_safeguarding_status() -> 'missing', '["child_protection_register"]'::jsonb, 'coach_sees_what_is_missing');
select is((select count(*)::int from public.safeguarding_checks), 2, 'coach_reads_only_own_rows');
select tests.authenticate_as_persona('player');
select is((select count(*)::int from public.safeguarding_checks), 0, 'player_reads_none');
select tests.authenticate_as_persona('admin');
select public.save_safeguarding_check(null, tests.user_id('coach'), null, 'child_protection_register', null, current_date, null, null);
select is((select e ->> 'status' from jsonb_array_elements(public.list_safeguarding_overview()) e where e ->> 'subject_user_id' = tests.user_id('coach')::text), 'expiring', 'all_present_one_expiring');
select tests.clear_authentication();

-- ══ Reminders: once per check, stage and recipient ═════════════════════════════════════════════════
select is(private.send_safeguarding_reminders(), 2, 'reminder_finds_expiring_and_recently_expired');
select is((select count(*)::int from public.notifications where type = 'safeguarding_expiring'), 1, 'person_notified_for_their_own_expiring_check');
create temp table n0 as select count(*)::int c from public.notifications where type like 'safeguarding%';
select is(private.send_safeguarding_reminders(), 2, 'second_run_same_candidates');
select is((select count(*)::int from public.notifications where type like 'safeguarding%'), (select c from n0), 'second_run_adds_nothing');

select is(private.notification_path('safeguarding_admin', '{}'), '/admin/safeguarding', 'path_safeguarding_admin');
select is(private.notification_path('safeguarding_expiring', '{}'), '/dashboard/safeguarding', 'path_safeguarding_self');

-- ══ Suspension, erasure ════════════════════════════════════════════════════════════════════════════
select tests.authenticate_as_persona('coach');
select is((public.export_my_data() -> 'safeguarding_checks') #>> '{0,check_type}', 'nrso', 'export_includes_own_checks');
select tests.clear_authentication();
update public.club_entitlements set billing_status = 'suspended';
select tests.authenticate_as_persona('admin');
select tests.expect_error($$select public.delete_safeguarding_check(gen_random_uuid())$$, 'CLUB_SUSPENDED');
select tests.clear_authentication();
update public.club_entitlements set billing_status = 'active';
select tests.authenticate_as_persona('coach');
select public.prepare_my_erasure();
select tests.clear_authentication();
select is((select count(*)::int from public.safeguarding_checks where subject_user_id = tests.user_id('coach')), 0, 'erasure_removes_own_checks');

select * from finish();
rollback;
