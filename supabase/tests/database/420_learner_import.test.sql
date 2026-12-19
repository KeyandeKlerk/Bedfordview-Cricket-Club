-- Learner import, guardian invitations, and protection until a guardian agrees (roadmap 3.3).
begin;
select plan(67);
select tests.make_persona('player');
select tests.make_persona('coach');
select tests.make_persona('admin');
select tests.create_user('mum', 'Mum@Home.test');
select tests.create_user('stranger');
update public.club_settings set junior_display = 'full';
select private.configure_email('resend', 'a@b.co', 'k', 'https://x.test');
create temp table t (k text primary key, v uuid);
insert into t values ('match', tests.seed_upcoming_match(2));
insert into t select 'season', season_id from public.matches where id = (select v from t where k = 'match');
insert into public.teams (name, category) values ('U13A', 'junior'), ('U14A', 'junior'), ('Firsts', 'senior');
insert into t select name, id from public.teams where name in ('U13A', 'U14A', 'Firsts');
grant select, insert on t to anon, authenticated;
create function pg_temp.tv(k text) returns uuid language sql stable as $$ select v from t where t.k = tv.k $$;
create function pg_temp.kid(first text, last text default 'Dlamini') returns uuid language sql stable security definer as $$
  select id from public.players where first_name = first and last_name = last order by created_at limit 1 $$;
create function pg_temp.row(first text, last text, dob date, team text default null, email text default null) returns jsonb language sql stable as $$
  select jsonb_build_object('first_name', first, 'last_name', last, 'date_of_birth', dob, 'team_id', (select v from t where k = team), 'guardian_email', email) $$;
create function pg_temp.mails(addr text) returns bigint language sql stable security definer as $$
  select count(*) from private.outbox where kind = 'guardian_invite' and payload ->> 'to' = addr $$;
grant execute on all functions in schema pg_temp to anon, authenticated;

-- ══ Rights ════════════════════════════════════════════════════════════════════════════════════════
select tests.authenticate_as_persona('coach');
select tests.expect_error(format($$select public.import_learners(%L, jsonb_build_array(pg_temp.row('A', 'B', '2015-01-01')))$$, pg_temp.tv('season')), 'FORBIDDEN');
select tests.expect_error($$select * from public.list_guardian_invites()$$, 'FORBIDDEN');
select tests.expect_error($$select public.remind_guardians()$$, 'FORBIDDEN');
select throws_ok($$update public.players set awaiting_consent = false$$, '42501', null, 'nobody_may_lift_the_protection');
select tests.authenticate_as_anon();
select throws_ok($$select public.import_learners(gen_random_uuid(), '[]')$$, '42501', null, 'not_visitors');
select throws_ok($$select * from public.my_guardian_invites()$$, '42501', null, 'visitors_have_no_invitations');

-- ══ All or none ═══════════════════════════════════════════════════════════════════════════════════
select tests.authenticate_as_persona('admin');
select tests.expect_error($$select public.import_learners(gen_random_uuid(), '[]')$$, 'INVALID_INPUT');
select tests.expect_error(format($$select public.import_learners(%L, jsonb_build_array(pg_temp.row('Good', 'One', '2015-01-01'), pg_temp.row('Bad', 'One', null)))$$, pg_temp.tv('season')), 'INVALID_INPUT');
select tests.expect_error(format($$select public.import_learners(%L, jsonb_build_array(pg_temp.row('Good', 'One', '2015-01-01'), pg_temp.row('Bad', 'One', '2015-01-01', null, 'nope')))$$, pg_temp.tv('season')), 'INVALID_INPUT');
select tests.expect_error(format($$select public.import_learners(%L, jsonb_build_array(pg_temp.row('Good', 'One', '2015-01-01'), pg_temp.row('Old', 'One', '1990-01-01', 'U13A')))$$, pg_temp.tv('season')), 'INVALID_INPUT');
select tests.expect_error(format($$select public.import_learners(%L, jsonb_build_array(pg_temp.row('Good', 'One', '2015-01-01') || '{"team_id":"11111111-1111-1111-1111-111111111111"}'))$$, pg_temp.tv('season')), 'NOT_FOUND');
select is(pg_temp.kid('Good', 'One'), null, 'nothing_left_of_a_refused_import');

-- ══ The import ════════════════════════════════════════════════════════════════════════════════════
create temp table list as select jsonb_build_array(
  pg_temp.row('Thabo', 'Dlamini', '2014-05-01', 'U13A', 'MUM@home.test '),
  pg_temp.row('Lerato', 'Dlamini', '2013-05-01', 'U14A', 'mum@home.test'),
  pg_temp.row('Sipho', 'Nkosi', '2014-02-01', 'U13A'),
  pg_temp.row('Sipho', 'Nkosi', '2012-02-01', 'U14A', 'other@home.test'),
  pg_temp.row('Greg', 'Grown', '1990-02-01', 'Firsts', 'wife@home.test')) as j;
select is(public.import_learners(pg_temp.tv('season'), (select j from list)),
  '{"added":5,"matched":0,"squads":5,"invited":3,"emailed":2}'::jsonb, 'added_with_squads_one_email_per_address');
select is((select count(*) from public.players where first_name = 'Sipho'), 2::bigint, 'same_name_other_birthday_is_someone_else');
select is((select array[is_junior, is_active, awaiting_consent] from public.players where id = pg_temp.kid('Thabo')), '{t,t,t}', 'a_child_waits');
select is((select array[is_junior, is_active, awaiting_consent] from public.players where id = pg_temp.kid('Greg', 'Grown')), '{f,t,f}', 'an_adult_does_not');
select is((select date_of_birth from public.player_private where player_id = pg_temp.kid('Thabo')), '2014-05-01'::date, 'date_of_birth_kept');
select is(public.import_learners(pg_temp.tv('season'), (select j from list)),
  '{"added":0,"matched":5,"squads":0,"invited":0,"emailed":0}'::jsonb, 'the_same_file_again_does_nothing');
select is(public.import_learners(pg_temp.tv('season'), jsonb_build_array(pg_temp.row(' thabo ', 'DLAMINI', '2014-05-01', 'U14A'))),
  '{"added":0,"matched":1,"squads":1,"invited":0,"emailed":0}'::jsonb, 'found_by_name_and_put_in_another_squad');
select tests.clear_authentication();
select is(pg_temp.mails('mum@home.test'), 1::bigint, 'one_email_for_two_children');
select ok((select payload ->> 'text' like '%Lerato, Thabo%' and payload ->> 'text' like '%https://x.test/dashboard/family%'
             and payload ->> 'text' not like '%Dlamini%' from private.outbox where kind = 'guardian_invite' and payload ->> 'to' = 'mum@home.test'), 'first_names_only_and_a_link');

-- ══ Someone already here under the same name ═══════════════════════════════════════════════════════
insert into public.players (first_name, last_name, is_junior) values ('Sam', 'Adult', false), ('Kid', 'Nodate', true);
insert into public.players (first_name, last_name, is_junior, user_id) values ('Own', 'Login', true, tests.user_id('stranger'));
select tests.authenticate_as_persona('admin');
select is(public.import_learners(null, jsonb_build_array(pg_temp.row('Sam', 'Adult', '2014-01-01'), pg_temp.row('Own', 'Login', '2014-01-01'), pg_temp.row('Kid', 'Nodate', '2014-01-01'))) - 'invited',
  '{"added":2,"matched":1,"squads":0,"emailed":0}'::jsonb, 'without_a_date_only_a_child_without_a_login_matches');
select is((select count(*) from public.players where last_name in ('Adult', 'Login') and is_junior and awaiting_consent), 2::bigint, 'the_children_are_protected_on_their_own');
select tests.expect_error($$select public.import_learners(null, jsonb_build_array(pg_temp.row('Needs', 'Season', '2014-01-01', 'U13A')))$$, 'NOT_FOUND');
select tests.authenticate_as_persona('coach');
select tests.expect_error(format($$update public.players set is_junior = false where id = %L$$, pg_temp.kid('Thabo')), 'FORBIDDEN');
select tests.clear_authentication();
delete from public.players where last_name in ('Adult', 'Login', 'Nodate');

-- ══ Staff see who is outstanding; nobody else sees addresses ══════════════════════════════════════
select tests.authenticate_as_persona('admin');
select results_eq($$select first_name, email, status, teams from public.list_guardian_invites() order by first_name, email nulls last$$,
  $$values ('Lerato', 'mum@home.test', 'invited', '{U14A}'::text[]), ('Sipho', 'other@home.test', 'invited', '{U14A}'), ('Sipho', null, 'no_email', '{U13A}'), ('Thabo', 'mum@home.test', 'invited', '{U13A,U14A}')$$, 'the_outstanding_list') ;
select is(public.remind_guardians(), 0, 'nobody_is_reminded_the_same_day');
select tests.authenticate_as_persona('coach');
select is((select count(*) from public.guardian_invites), 0::bigint, 'a_coach_reads_no_addresses');
select is((select first_name from public.players where id = pg_temp.kid('Thabo')), 'Thabo', 'but_works_with_the_learner');

-- ══ Visitors: hidden whatever the setting ═════════════════════════════════════════════════════════
select tests.clear_authentication();
insert into public.match_players (match_id, side, player_id, batting_order) values (pg_temp.tv('match'), 'home', pg_temp.kid('Thabo'), 1);
insert into public.selections (match_id, player_id, status, position, role, announced_at) values (pg_temp.tv('match'), pg_temp.kid('Thabo'), 'selected', 1, 'player', now()) ;
insert into public.consents (subject_player_id, kind, version, given_by_user_id) values (pg_temp.kid('Thabo'), 'photo', 'v1', tests.user_id('mum'));
insert into public.player_guardians (guardian_user_id, player_id) values (tests.user_id('mum'), pg_temp.kid('Thabo'));
select is(private.gallery_player_cleared(pg_temp.kid('Thabo')), false, 'no_photos_while_waiting');
delete from public.player_guardians where player_id = pg_temp.kid('Thabo');
insert into t values ('thabo', pg_temp.kid('Thabo')), ('lerato', pg_temp.kid('Lerato'));
select tests.authenticate_as_anon();
select is((select count(*) from public.public_players where id = pg_temp.tv('thabo')), 0::bigint, 'not_in_the_squad_list');
select is((select count(*) from public.public_player_names where id = pg_temp.tv('thabo')), 0::bigint, 'in_no_statistics');
select is((select display_name from public.public_match_players where match_id = pg_temp.tv('match') and side = 'home' and batting_order = 1), 'Junior player', 'unnamed_on_the_scorecard');
select is((select count(*) from public.public_match_players where player_id = pg_temp.tv('thabo')), 0::bigint, 'without_an_id');
select is((select count(*) from public.public_selections where match_id = pg_temp.tv('match') and player_id is null), 1::bigint, 'unnamed_on_the_team_sheet');

-- ══ The guardian ══════════════════════════════════════════════════════════════════════════════════
select tests.authenticate_as('stranger');
select is((select count(*) from public.my_guardian_invites()), 0::bigint, 'a_stranger_sees_nothing');
select tests.expect_error(format($$select public.accept_guardian_invite(%L, 'parent', 'v1')$$, pg_temp.tv('thabo')), 'NOT_FOUND');
select tests.expect_error(format($$select public.decline_guardian_invite(%L)$$, pg_temp.tv('thabo')), 'NOT_FOUND');
select tests.clear_authentication();
update auth.users set email_confirmed_at = null where id = tests.user_id('mum');
select tests.authenticate_as('mum');
select is((select count(*) from public.my_guardian_invites()), 0::bigint, 'nor_an_unconfirmed_address');
select tests.clear_authentication();
update auth.users set email_confirmed_at = now() where id = tests.user_id('mum');
select tests.authenticate_as('mum');
select results_eq($$select first_name, last_initial from public.my_guardian_invites()$$, $$values ('Lerato', 'D'), ('Thabo', 'D')$$, 'both_children');
select tests.expect_error(format($$select public.accept_guardian_invite(%L, 'aunt', 'v1')$$, pg_temp.tv('thabo')), 'INVALID_INPUT');
select is(jsonb_array_length(public.export_my_data() -> 'guardian_invitations'), 2, 'in_your_own_data');
select lives_ok(format($$select public.accept_guardian_invite(%L, 'parent', 'v1')$$, pg_temp.tv('thabo')), 'agrees');
select lives_ok(format($$select public.decline_guardian_invite(%L)$$, pg_temp.tv('lerato')), 'or_not');
select is((select count(*) from public.my_guardian_invites()), 0::bigint, 'nothing_left_to_answer');
select tests.expect_error(format($$select public.accept_guardian_invite(%L, 'parent', 'v1')$$, pg_temp.tv('thabo')), 'NOT_FOUND');
select is((select relationship from public.player_guardians where player_id = pg_temp.tv('thabo')), 'parent', 'linked');
select is((select array_agg(kind order by kind) from public.consents where subject_player_id = pg_temp.tv('thabo') and given_by_user_id = tests.user_id('mum')), '{guardian_consent,photo,privacy_notice}', 'consent_recorded');
select tests.authenticate_as_anon();
select is((select display_name from public.public_players where id = pg_temp.tv('thabo')), 'Thabo Dlamini', 'now_public');
select is((select display_name from public.public_match_players where match_id = pg_temp.tv('match') and side = 'home' and batting_order = 1), 'Thabo Dlamini', 'named_on_old_scorecards_too');
select is((select count(*) from public.public_players where id = pg_temp.tv('lerato')), 0::bigint, 'a_declined_child_stays_protected');

-- ══ Follow-up ═════════════════════════════════════════════════════════════════════════════════════
select tests.authenticate_as_persona('admin');
select results_eq($$select first_name, status from public.list_guardian_invites() where first_name in ('Thabo', 'Lerato')$$, $$values ('Lerato', 'declined')$$, 'staff_see_the_answer');
select is(public.import_learners(pg_temp.tv('season'), jsonb_build_array(pg_temp.row('Thabo', 'Dlamini', '2014-05-01', null, 'new@home.test'))) -> 'invited', '0', 'a_child_with_a_guardian_is_left_alone');
select tests.expect_error(format($$select public.invite_guardian(%L, 'x@y.test')$$, pg_temp.tv('thabo')), 'INVALID_INPUT');
select tests.expect_error(format($$select public.invite_guardian(%L, 'nope')$$, pg_temp.tv('lerato')), 'INVALID_INPUT');
select is(public.invite_guardian(pg_temp.tv('lerato'), 'Stranger@test.local'), true, 'a_corrected_address_gets_an_email');
select tests.authenticate_as('mum');
select is((select count(*) from public.my_guardian_invites()), 0::bigint, 'the_old_address_loses_it');
select tests.authenticate_as('stranger');
select is((select count(*) from public.my_guardian_invites()), 1::bigint, 'the_new_one_has_it');
select tests.clear_authentication();
update public.guardian_invites set emailed_at = now() - interval '25 hours';
select tests.authenticate_as_persona('admin');
select is(public.remind_guardians(), 2, 'a_day_later_they_are');
select tests.clear_authentication();
select lives_ok($$select private.prepare_my_erasure_impl() from (select set_config('request.jwt.claims', json_build_object('sub', tests.user_id('stranger'), 'role', 'authenticated')::text, true)) s$$, 'erasure');
select tests.clear_authentication();
select is((select count(*) from public.guardian_invites where invitee_email = 'stranger@test.local'), 0::bigint, 'removes_invitations');
select ok((select count(*) from audit.log where table_name = 'guardian_invites' and coalesce(new_values, old_values) ->> 'invitee_email' = 'stranger@test.local') > 0, 'address_in_the_audit_log');
select tests.authenticate_as_service_role();
reset role;
select ok(audit.pseudonymise_subject(tests.user_id('stranger'), null, 'stranger@test.local') > 0, 'erased');
select is((select count(*) from audit.log where table_name = 'guardian_invites' and (old_values ->> 'invitee_email' = 'stranger@test.local' or new_values ->> 'invitee_email' = 'stranger@test.local')), 0::bigint, 'and_gone_from_it');
select tests.clear_authentication();
update public.club_entitlements set features = features || '{"juniors":false}';
select tests.authenticate_as('mum');
select tests.expect_error(format($$select public.decline_guardian_invite(%L)$$, pg_temp.tv('lerato')), 'FEATURE_DISABLED');
select tests.authenticate_as_persona('admin');
select tests.expect_error($$select public.import_learners(null, jsonb_build_array(pg_temp.row('A', 'B', '2014-01-01')))$$, 'FEATURE_DISABLED');
select tests.clear_authentication();
update public.club_entitlements set features = features || '{"juniors":true}';
delete from vault.secrets where name = 'email_api_key';
select tests.authenticate_as_persona('admin');
select is(public.import_learners(pg_temp.tv('season'), jsonb_build_array(pg_temp.row('Ayanda', 'Zulu', '2014-05-01', null, 'z@home.test'))),
  '{"added":1,"matched":0,"squads":0,"invited":1,"emailed":0}'::jsonb, 'email_off_still_invites');
select * from finish();
rollback;
