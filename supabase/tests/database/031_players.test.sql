begin;
select plan(61);
update public.club_settings set junior_display = 'first_name_initial';

select tests.make_persona('player');
select tests.make_persona('other_player');
select tests.make_persona('guardian');
select tests.make_persona('coach');
select tests.make_persona('scorer');
select tests.make_persona('shop');
select tests.make_persona('admin');

insert into public.player_private (player_id, email, phone, date_of_birth)
  values (tests.player_id('junior'), 'sam@test.local', '0820000000', '2015-01-01')
  on conflict (player_id) do update set email = excluded.email, phone = excluded.phone, date_of_birth = excluded.date_of_birth;
update public.player_private set email = 'pat@test.local', phone = '0821111111' where player_id = tests.player_id('player');

-- anon
select tests.authenticate_as_anon();
select throws_ok($$select * from public.players$$, '42501', null, 'anon_cannot_select_players_table');
select throws_ok($$select * from public.player_private$$, '42501', null, 'anon_cannot_select_player_private');
select cmp_ok((select count(*) from public.public_players), '>=', 3::bigint, 'anon_reads_public_players');
select is((select display_name from public.public_players where id = tests.player_id('player')), 'Pat Player', 'adult_shown_in_full');
select is((select display_name from public.public_players where id = tests.player_id('junior')), 'Sam S.', 'junior_shown_as_first_name_initial');
select tests.clear_authentication();

update public.club_settings set junior_display = 'hidden';
select tests.authenticate_as_anon();
select is((select count(*) from public.public_players where id = tests.player_id('junior')), 0::bigint, 'junior_hidden_when_hidden');
select tests.authenticate_as_persona('player');
select is((select count(*) from public.public_players where id = tests.player_id('junior')), 0::bigint, 'junior_hidden_from_players_when_hidden');
select tests.authenticate_as_persona('guardian');
select is((select first_name from public.players where id = tests.player_id('junior')), 'Sam', 'guardian_sees_full_name_when_hidden');
select tests.clear_authentication();
update public.club_settings set junior_display = 'full';
select tests.authenticate_as_anon();
select is((select display_name from public.public_players where id = tests.player_id('junior')), 'Sam Smith', 'junior_shown_full');
select tests.clear_authentication();
update public.club_settings set junior_display = 'first_name_initial';

-- private reads
select tests.authenticate_as_persona('other_player');
select is((select count(*) from public.player_private where player_id <> tests.player_id('other_player')), 0::bigint, 'other_player_cannot_read_private');
select is((select count(*) from public.players where id = tests.player_id('junior')), 0::bigint, 'other_player_cannot_read_junior_base_row');
select cmp_ok((select count(*) from public.players), '>=', 2::bigint, 'authenticated_reads_active_adult_players');
select tests.authenticate_as_persona('player');
select is((select email from public.player_private where player_id = tests.player_id('player')), 'pat@test.local', 'player_reads_own_private');
select tests.authenticate_as_persona('guardian');
select is((select email from public.player_private where player_id = tests.player_id('junior')), 'sam@test.local', 'guardian_reads_dependant_private');
select tests.authenticate_as_persona('coach');
select is((select count(*) from public.player_private), 3::bigint, 'coach_reads_private');
select tests.authenticate_as_persona('scorer');
select is((select count(*) from public.player_private), 0::bigint, 'scorer_cannot_read_private');
select tests.authenticate_as_persona('shop');
select is((select count(*) from public.player_private), 0::bigint, 'shop_cannot_read_private');

-- writes
select tests.authenticate_as_persona('guardian');
update public.player_private set phone = '0830000000' where player_id = tests.player_id('junior');
select is((select phone from public.player_private where player_id = tests.player_id('junior')), '0830000000', 'guardian_edits_unclaimed_dependant');
select tests.authenticate_as_persona('scorer');
select is_empty($$update public.players set jersey_number = 99 where id = tests.player_id('player') returning id$$, 'scorer_cannot_update_players');
select tests.clear_authentication();
select is((select jersey_number from public.players where id = tests.player_id('player')), null, 'scorer_update_leaves_row_unchanged');
select tests.authenticate_as_persona('coach');
select throws_ok(format($$update public.players set user_id = %L where id = tests.player_id('junior')$$, tests.user_id('other_player')), '42501', null, 'coach_cannot_set_user_id');
select tests.clear_authentication();
update public.players set user_id = tests.user_id('shop') where id = tests.player_id('junior');
select tests.authenticate_as_persona('guardian');
update public.player_private set phone = '0840000000' where player_id = tests.player_id('junior');
select is((select phone from public.player_private where player_id = tests.player_id('junior')), '0830000000', 'guardian_cannot_edit_claimed_dependant');
select tests.clear_authentication();
update public.players set user_id = null where id = tests.player_id('junior');

-- add_dependant
select tests.authenticate_as_persona('player');
select lives_ok($$select public.add_dependant('Kid', 'Player', '2014-05-05', 'parent')$$, 'add_dependant_runs');
select is((select count(*) from public.player_guardians where guardian_user_id = tests.user_id('player')), 1::bigint, 'add_dependant_creates_guardian_link');
-- Final review (Important 2): a new dependant starts inactive; the guardian still sees and edits it.
create temp table dep as select g.player_id from public.player_guardians g where g.guardian_user_id = tests.user_id('player');
grant select on dep to anon, authenticated;
select is((select is_active from public.players where id = (select player_id from dep)), false, 'new_dependant_is_inactive');
select lives_ok(format($$select public.update_my_player_private(%L, '{"phone":"0845555555"}')$$, (select player_id from dep)),
  'guardian_edits_inactive_dependant');
select is((select phone from public.player_private where player_id = (select player_id from dep)), '0845555555',
  'guardian_sees_inactive_dependant_private');
-- Cap: 10 dependants per guardian (one exists; nine more succeed, the eleventh is rejected).
select lives_ok($$select public.add_dependant('Kid' || n, 'Player', '2014-05-05', 'parent') from generate_series(2, 10) n$$,
  'add_dependant_up_to_cap');
select tests.expect_error($$select public.add_dependant('Kid11', 'Player', '2014-05-05', 'parent')$$, 'INVALID_INPUT');
select tests.clear_authentication();
select tests.authenticate_as_anon();
select is((select count(*) from public.public_players where id = (select player_id from dep)), 0::bigint,
  'inactive_dependant_not_in_public_players');
select is((select count(*) from public.public_player_names where id = (select player_id from dep)), 0::bigint,
  'never_active_dependant_not_in_public_player_names');
select tests.clear_authentication();
-- Not selectable until activated (junior competition so only the active flag is in play).
create temp table jm as select tests.seed_upcoming_match(2) as id;
grant select on jm to authenticated;
update public.teams set category = 'junior', name = 'Junior side'
 where id = (select team_id from public.matches where id = (select id from jm));
select tests.authenticate_as_persona('coach');
select tests.expect_error(format($$select public.save_selection(%L, '[{"player_id":"%s","position":1}]')$$,
  (select id from jm), (select player_id from dep)), 'INVALID_INPUT');
update public.players set is_active = true where id = (select player_id from dep);
select lives_ok(format($$select public.save_selection(%L, '[{"player_id":"%s","position":1}]')$$,
  (select id from jm), (select player_id from dep)), 'activated_dependant_selectable');
select tests.clear_authentication();
select tests.authenticate_as_anon();
select is((select display_name from public.public_players where id = (select player_id from dep)), 'Kid P.',
  'activated_dependant_in_public_players');
select tests.clear_authentication();
update public.club_entitlements set features = '{"juniors":false}';
select tests.authenticate_as_persona('player');
select tests.expect_error($$select public.add_dependant('Kid2', 'Player', '2014-05-05', 'parent')$$, 'FEATURE_DISABLED');
select tests.clear_authentication();
update public.club_entitlements set features = '{"juniors":true}';

-- consents
select tests.authenticate_as_persona('guardian');
select tests.expect_error(format($$select public.give_consent(%L, 'photo', 'v1')$$, tests.player_id('player')), 'FORBIDDEN');
select lives_ok(format($$select public.give_consent(%L, 'photo', 'v1')$$, tests.player_id('junior')), 'give_consent_for_dependant');
select is((select count(*) from public.consents where subject_player_id = tests.player_id('junior') and given_by_user_id = tests.user_id('guardian') and withdrawn_at is null), 1::bigint, 'give_consent_records_row');
select tests.clear_authentication();
update public.club_entitlements set billing_status = 'suspended';
select tests.authenticate_as_persona('guardian');
select lives_ok(format($$select public.withdraw_consent(%L)$$, (select id from public.consents limit 1)), 'withdraw_consent_allowed_when_suspended');
select tests.clear_authentication();
update public.club_entitlements set billing_status = 'active';

-- withdraw details
select tests.authenticate_as_persona('guardian');
select lives_ok(format($$select public.withdraw_consent(%L)$$, (select id from public.consents limit 1)), 'withdraw_consent_runs');
select ok((select withdrawn_at is not null from public.consents limit 1), 'withdraw_sets_withdrawn_at');
select lives_ok(format($$select public.withdraw_consent(%L)$$, (select id from public.consents limit 1)), 'second_withdrawal_is_noop');
select ok((select withdrawn_at is not null from public.consents limit 1), 'withdrawn_at_still_set_after_second_withdrawal');
select tests.authenticate_as_persona('other_player');
select tests.expect_error(format($$select public.withdraw_consent(%L)$$, (select id from public.consents limit 1)), 'NOT_FOUND');
select tests.clear_authentication();
select throws_ok($$update public.consents set kind = 'marketing'$$, 'P0001', 'INVALID_INPUT', 'consents_immutable_except_withdrawn_at');
select tests.authenticate_as_persona('guardian');
select throws_ok(format($$insert into public.consents (subject_player_id, kind, version) values (%L, 'photo', 'v1')$$, tests.player_id('junior')), '42501', null, 'direct_insert_consents_denied');
select throws_ok(format($$insert into public.player_guardians (guardian_user_id, player_id) values (%L, %L)$$, tests.user_id('guardian'), tests.player_id('player')), '42501', null, 'direct_insert_player_guardians_denied');

-- update_my_player_private
select tests.expect_error(format($$select public.update_my_player_private(%L, '{"bogus":"x"}')$$, tests.player_id('junior')), 'INVALID_INPUT');
select tests.expect_error(format($$select public.update_my_player_private(%L, '{"player_id":"x"}')$$, tests.player_id('junior')), 'INVALID_INPUT');
select tests.expect_error(format($$select public.update_my_player_private(%L, '{"email":5}')$$, tests.player_id('junior')), 'INVALID_INPUT');
select tests.expect_error(format($$select public.update_my_player_private(%L, '{"email":"not-an-email"}')$$, tests.player_id('junior')), 'INVALID_INPUT');
select tests.expect_error(format($$select public.update_my_player_private(%L, '{"phone":"abc"}')$$, tests.player_id('junior')), 'INVALID_INPUT');
select tests.expect_error(format($$select public.update_my_player_private(%L, '{"date_of_birth":"nope"}')$$, tests.player_id('junior')), 'INVALID_INPUT');
select tests.expect_error(format($$select public.update_my_player_private(%L, '{"date_of_birth":"1990-01-01"}')$$, tests.player_id('junior')), 'INVALID_INPUT');
select throws_ok(format($$update public.player_private set date_of_birth = '1990-01-01' where player_id = %L$$, tests.player_id('junior')), 'P0001', 'INVALID_INPUT', 'direct_update_adult_dob_rejected');
select tests.expect_error(format($$select public.update_my_player_private(%L, '{"phone":"0831234567"}')$$, tests.player_id('player')), 'FORBIDDEN');
select lives_ok(format($$select public.update_my_player_private(%L, '{"email":"sam2@test.local","medical_notes":"none"}')$$, tests.player_id('junior')), 'update_my_player_private_valid');
select is((select email from public.player_private where player_id = tests.player_id('junior')), 'sam2@test.local', 'update_my_player_private_applied');
select tests.clear_authentication();
update public.players set user_id = tests.user_id('shop') where id = tests.player_id('junior');
select tests.authenticate_as_persona('guardian');
select tests.expect_error(format($$select public.update_my_player_private(%L, '{"phone":"0831234567"}')$$, tests.player_id('junior')), 'FORBIDDEN');
select tests.clear_authentication();
update public.players set user_id = null where id = tests.player_id('junior');

-- suspended
update public.club_entitlements set billing_status = 'suspended';
select tests.authenticate_as_persona('guardian');
select tests.expect_error(format($$select public.update_my_player_private(%L, '{"phone":"0831234567"}')$$, tests.player_id('junior')), 'CLUB_SUSPENDED');
select tests.expect_error(format($$select public.give_consent(%L, 'photo', 'v2')$$, tests.player_id('junior')), 'CLUB_SUSPENDED');
select tests.clear_authentication();

select * from finish();
rollback;
