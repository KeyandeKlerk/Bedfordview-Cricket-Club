begin;
select plan(37);

select tests.make_persona('player');
select tests.make_persona('other_player');
select tests.make_persona('guardian');
select tests.make_persona('coach');
select tests.make_persona('scorer');
select tests.make_persona('shop');
select tests.make_persona('admin');

-- unclaimed adult players to claim (created as the privileged test session)
insert into public.players (id, first_name, last_name) values
  ('00000000-0000-0000-0000-0000000000a1', 'Adam', 'Adult'),
  ('00000000-0000-0000-0000-0000000000a2', 'Abel', 'Adult'),
  ('00000000-0000-0000-0000-0000000000a3', 'Alan', 'Adult');
select tests.create_user('child', 'Sam.Child@Test.Local');

-- forced pending
select tests.authenticate_as_persona('scorer');
select lives_ok($$select public.submit_claim('00000000-0000-0000-0000-0000000000a1', 'That is me')$$, 'submit_claim_ok');
select is((select status from public.player_claims where player_id = '00000000-0000-0000-0000-0000000000a1'), 'pending', 'claim_forced_pending');
select throws_ok($$insert into public.player_claims (player_id, user_id, claimant_email, status)
  values ('00000000-0000-0000-0000-0000000000a2', auth.uid(), 'x@y.z', 'approved')$$, '42501', null, 'claim_direct_insert_denied');
select throws_ok($$update public.player_claims set status = 'approved'$$, '42501', null, 'claim_direct_update_denied');
select is((select claimant_email from public.player_claims where player_id = '00000000-0000-0000-0000-0000000000a1'), 'scorer@test.local', 'claimant_email_from_auth');
select is((select count(*) from public.player_claims), 1::bigint, 'owner_reads_own_claim');

-- other users cannot see it
select tests.authenticate_as_persona('coach');
select is((select count(*) from public.player_claims), 0::bigint, 'other_user_cannot_read_claim');

-- second pending claim on the same player
select throws_ok($$select public.submit_claim('00000000-0000-0000-0000-0000000000a1', null)$$, 'P0001', 'CLAIM_EXISTS', 'second_pending_claim');

-- owner cancels
select tests.authenticate_as_persona('scorer');
select public.cancel_claim((select id from public.player_claims where player_id = '00000000-0000-0000-0000-0000000000a1'));
select is((select status from public.player_claims where player_id = '00000000-0000-0000-0000-0000000000a1'), 'cancelled', 'owner_cancels_pending');
select throws_ok(format($$select public.cancel_claim(%L)$$, (select id from public.player_claims limit 1)), 'P0001', 'INVALID_TRANSITION', 'cancel_non_pending_rejected');
-- after cancel the player can be claimed again
select lives_ok($$select public.submit_claim('00000000-0000-0000-0000-0000000000a1', null)$$, 'resubmit_after_cancel');

-- someone else cannot cancel it
select tests.authenticate_as_persona('coach');
select throws_ok(format($$select public.cancel_claim(%L)$$, (select id from public.player_claims where status = 'pending' limit 1)), 'P0001', 'NOT_FOUND', 'non_owner_cannot_cancel');
select tests.clear_authentication();

-- juniors
select tests.authenticate_as_persona('scorer');
select throws_ok(format($$select public.submit_claim(%L, null)$$, tests.player_id('junior')), 'P0001', 'FORBIDDEN', 'non_guardian_cannot_claim_junior');
select tests.authenticate_as_persona('guardian');
select throws_ok(format($$select public.submit_claim(%L, null)$$, tests.player_id('junior')), 'P0001', 'FORBIDDEN', 'guardian_can_claim_junior_on_behalf_rejected');
-- only a guardian may invite
select tests.authenticate_as_persona('scorer');
select throws_ok(format($$select public.invite_dependant_claim(%L, 'sam.child@test.local')$$, tests.player_id('junior')), 'P0001', 'FORBIDDEN', 'non_guardian_cannot_invite');
select tests.authenticate_as_persona('guardian');
select throws_ok(format($$select public.invite_dependant_claim(%L, 'not-an-email')$$, tests.player_id('junior')), 'P0001', 'INVALID_INPUT', 'invite_validates_email');
select throws_ok(format($$select public.invite_dependant_claim(%L, 'GUARDIAN@test.local')$$, tests.player_id('junior')), 'P0001', 'INVALID_INPUT', 'guardian_cannot_invite_own_email');
select public.invite_dependant_claim(tests.player_id('junior'), 'someone.else@test.local');
select public.invite_dependant_claim(tests.player_id('junior'), ' Sam.Child@Test.Local ');
select is((select invitee_email from public.player_claim_invites where player_id = tests.player_id('junior')), 'sam.child@test.local', 'reinvite_replaces_and_lowercases');
select is((select count(*) from public.player_claim_invites), 1::bigint, 'one_invite_per_player');
select tests.authenticate_as_persona('scorer');
select is((select count(*) from public.player_claim_invites), 0::bigint, 'non_guardian_cannot_read_invite');
-- uninvited email still refused
select throws_ok(format($$select public.submit_claim(%L, null)$$, tests.player_id('junior')), 'P0001', 'FORBIDDEN', 'uninvited_email_cannot_claim_junior');

-- guardian with a matching invite (planted directly) still cannot claim their own dependant
select tests.clear_authentication();
update public.player_claim_invites set invitee_email = 'guardian@test.local' where player_id = tests.player_id('junior');
select tests.authenticate_as_persona('guardian');
select throws_ok(format($$select public.submit_claim(%L, null)$$, tests.player_id('junior')), 'P0001', 'FORBIDDEN', 'guardian_with_matching_invite_cannot_claim_own_dependant');
select public.invite_dependant_claim(tests.player_id('junior'), 'sam.child@test.local');

-- invited child claims; admin approves
select tests.authenticate_as('child');
select lives_ok(format($$select public.submit_claim(%L, 'I am Sam')$$, tests.player_id('junior')), 'invited_child_can_claim_junior');
select tests.authenticate_as_persona('admin');
select public.review_claim((select id from public.player_claims where player_id = tests.player_id('junior')), true, 'ok');
select is((select user_id from public.players where id = tests.player_id('junior')), tests.user_id('child'), 'approve_junior_links_child');
select is((select count(*) from public.player_claim_invites), 0::bigint, 'approve_consumes_invite');

-- admin approves adult
select public.review_claim((select id from public.player_claims where player_id = '00000000-0000-0000-0000-0000000000a1' and status = 'pending'), true, null);
select is((select user_id from public.players where id = '00000000-0000-0000-0000-0000000000a1'), tests.user_id('scorer'), 'admin_approve_links_user');
select is((select status from public.player_claims where player_id = '00000000-0000-0000-0000-0000000000a1' and status <> 'cancelled'), 'approved', 'approved_status_set');
select throws_ok(format($$select public.review_claim(%L, false, null)$$, (select id from public.player_claims where status = 'approved' limit 1)), 'P0001', 'INVALID_TRANSITION', 'review_non_pending_rejected');
select tests.clear_authentication();

-- linked players / linked users cannot claim
select tests.authenticate_as_persona('coach');
select throws_ok($$select public.submit_claim('00000000-0000-0000-0000-0000000000a1', null)$$, 'P0001', 'CLAIM_EXISTS', 'submit_on_already_linked_player');
select tests.authenticate_as_persona('player');
select throws_ok($$select public.submit_claim('00000000-0000-0000-0000-0000000000a2', null)$$, 'P0001', 'CLAIM_EXISTS', 'user_with_player_cannot_claim_another');

-- approve when the player was linked in the meantime
select tests.authenticate_as_persona('coach');
select public.submit_claim('00000000-0000-0000-0000-0000000000a3', null);
select tests.clear_authentication();
update public.players set user_id = tests.user_id('shop') where id = '00000000-0000-0000-0000-0000000000a3';
select tests.authenticate_as_persona('admin');
select throws_ok(format($$select public.review_claim(%L, true, null)$$, (select id from public.player_claims where player_id = '00000000-0000-0000-0000-0000000000a3')), 'P0001', 'CLAIM_EXISTS', 'approve_already_claimed');
-- rejection works regardless
select public.review_claim((select id from public.player_claims where player_id = '00000000-0000-0000-0000-0000000000a3'), false, 'no');
select is((select status from public.player_claims where player_id = '00000000-0000-0000-0000-0000000000a3'), 'rejected', 'admin_rejects');

-- non-admin cannot review
select tests.clear_authentication();
update public.players set user_id = null where id = '00000000-0000-0000-0000-0000000000a3';
select tests.authenticate_as_persona('shop');
select public.submit_claim('00000000-0000-0000-0000-0000000000a2', null);
select tests.authenticate_as_persona('player');
select throws_ok(format($$select public.review_claim(%L, true, null)$$, (select id from public.player_claims where status = 'pending' limit 1)), 'P0001', 'FORBIDDEN', 'player_cannot_review');
select tests.authenticate_as_persona('shop');
select throws_ok(format($$select public.review_claim(%L, true, null)$$, (select id from public.player_claims where status = 'pending' limit 1)), 'P0001', 'FORBIDDEN', 'claimant_cannot_review_own_claim');

-- one pending claim per user
select tests.authenticate_as_persona('shop');
select throws_ok($$select public.submit_claim('00000000-0000-0000-0000-0000000000a3', null)$$, 'P0001', 'CLAIM_EXISTS', 'one_pending_claim_per_user');

-- anon and suspended
select tests.authenticate_as_anon();
select throws_ok($$select public.submit_claim('00000000-0000-0000-0000-0000000000a3', null)$$, '42501', null, 'anon_cannot_submit');
select tests.clear_authentication();
update public.club_entitlements set billing_status = 'suspended';
select tests.authenticate_as_persona('coach');
select throws_ok($$select public.submit_claim('00000000-0000-0000-0000-0000000000a3', null)$$, 'P0001', 'CLUB_SUSPENDED', 'suspended_club_blocks_submit');
select tests.clear_authentication();

select * from finish();
rollback;
