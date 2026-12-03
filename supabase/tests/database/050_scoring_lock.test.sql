begin;
select plan(45);

select tests.make_persona('scorer');
select tests.make_persona('other_scorer');
select tests.make_persona('player');
select tests.make_persona('coach');
select tests.make_persona('admin');

create temp table t (k text primary key, v uuid);
grant select on t to anon, authenticated;
insert into t values ('m', tests.seed_upcoming_match(11)),
  ('s1', '00000000-0000-0000-0000-000000000051'),
  ('s2', '00000000-0000-0000-0000-000000000052');
create function pg_temp.v(key text) returns uuid language sql stable as $$ select v from t where k = key $$;
grant execute on function pg_temp.v(text) to anon, authenticated;
-- The DETAIL of the error a statement raises (null when it succeeds).
create function pg_temp.err_detail(q text) returns text language plpgsql as $$
declare d text;
begin
  execute q;
  return null;
exception when others then
  get stacked diagnostics d = pg_exception_detail;
  return d;
end $$;
grant execute on function pg_temp.err_detail(text) to anon, authenticated;

-- ── Execution surface ──
select ok(not has_function_privilege('anon', 'public.acquire_scoring_lock(uuid, uuid)', 'execute'), 'anon_has_no_execute_on_acquire');
select tests.authenticate_as_anon();
select throws_ok(format($$select public.acquire_scoring_lock(%L, %L)$$, pg_temp.v('m'), pg_temp.v('s1')), '42501', null, 'anon_cannot_acquire_lock');
select tests.clear_authentication();

select tests.authenticate_as_persona('player');
select tests.expect_error(format($$select public.acquire_scoring_lock(%L, %L)$$, pg_temp.v('m'), pg_temp.v('s1')), 'FORBIDDEN');
select tests.clear_authentication();

-- Coach does not imply scorer.
select tests.authenticate_as_persona('coach');
select tests.expect_error(format($$select public.acquire_scoring_lock(%L, %L)$$, pg_temp.v('m'), pg_temp.v('s1')), 'FORBIDDEN');
select tests.clear_authentication();

-- Lock table is private, both roles.
select tests.authenticate_as_anon();
select throws_ok($$select * from private.scoring_sessions$$, '42501', null, 'lock_table_not_readable_anon');
select tests.clear_authentication();
select tests.authenticate_as_persona('scorer');
select throws_ok($$select * from private.scoring_sessions$$, '42501', null, 'lock_table_not_readable_authenticated');
select throws_ok($$delete from private.scoring_sessions$$, '42501', null, 'lock_table_not_writable_authenticated');

-- ── Acquire / renew ──
select is(public.acquire_scoring_lock(pg_temp.v('m'), pg_temp.v('s1')) ->> 'held', 'true', 'scorer_acquires_lock');
select is(public.acquire_scoring_lock(pg_temp.v('m'), pg_temp.v('s1')) ->> 'held', 'true', 'same_session_reacquire_renews');
select tests.expect_error(format($$select public.acquire_scoring_lock(%L, %L)$$, pg_temp.v('m'), pg_temp.v('s2')), 'LOCK_HELD');
-- The same user in another session is told it is their own other tab/device, not "ask Scorer to hand over".
select is(pg_temp.err_detail(format($$select public.acquire_scoring_lock(%L, %L)$$, pg_temp.v('m'), pg_temp.v('s2'))),
  'Scoring is in progress in your other tab or device.', 'same_user_other_session_is_named_as_self');
select lives_ok(format($$select public.renew_scoring_lock(%L, %L)$$, pg_temp.v('m'), pg_temp.v('s1')), 'holder_renews');
select tests.expect_error(format($$select public.acquire_scoring_lock(%L, gen_random_uuid())$$, '00000000-0000-0000-0000-00000000dead'), 'NOT_FOUND');
select tests.clear_authentication();

select tests.authenticate_as_persona('other_scorer');
select tests.expect_error(format($$select public.acquire_scoring_lock(%L, %L)$$, pg_temp.v('m'), pg_temp.v('s2')), 'LOCK_HELD');
select throws_ok(format($$select public.acquire_scoring_lock(%L, %L)$$, pg_temp.v('m'), pg_temp.v('s2')),
  'P0001', 'LOCK_HELD', 'second_scorer_gets_lock_held');
-- Another scorer without a player profile is told which one holds it (staff label, as list_scorers), not 'Scorer'.
select is(pg_temp.err_detail(format($$select public.acquire_scoring_lock(%L, %L)$$, pg_temp.v('m'), pg_temp.v('s2'))),
  'Scoring is in progress by Scorer (scorer).', 'other_scorer_sees_distinguishable_holder');
select tests.clear_authentication();
-- ...while the public status view stays anonymous.
select is((select scorer_display_name from public.match_scoring_status where match_id = pg_temp.v('m')), 'Scorer',
  'public_status_keeps_anonymous_name');
select tests.authenticate_as_persona('other_scorer');
-- A different user replaying the holder's session_id must not get the lock.
select tests.expect_error(format($$select public.acquire_scoring_lock(%L, %L)$$, pg_temp.v('m'), pg_temp.v('s1')), 'LOCK_HELD');
select tests.expect_error(format($$select public.renew_scoring_lock(%L, %L)$$, pg_temp.v('m'), pg_temp.v('s1')), 'NOT_LOCK_HOLDER');
-- Releasing someone else's lock is a no-op.
select public.release_scoring_lock(pg_temp.v('m'), pg_temp.v('s1'));
select tests.clear_authentication();
select is((select count(*) from private.scoring_sessions where match_id = pg_temp.v('m')), 1::bigint, 'non_holder_release_is_noop');

-- ── Public status view ──
select hasnt_column('public', 'match_scoring_status', 'session_id', 'status_view_hides_ids');
select hasnt_column('public', 'match_scoring_status', 'holder_user_id', 'status_view_hides_holder_user_id');
select columns_are('public', 'match_scoring_status', array['match_id', 'scorer_display_name', 'since'], 'status_view_columns');
select tests.authenticate_as_anon();
select is((select scorer_display_name from public.match_scoring_status where match_id = pg_temp.v('m')), 'Scorer', 'status_view_anon_readable_generic_name');
select tests.clear_authentication();
-- A scorer with a linked player shows that name.
update public.players set user_id = tests.user_id('scorer') where id = tests.squad_player(pg_temp.v('m'), 13);
select tests.authenticate_as_anon();
select is((select scorer_display_name from public.match_scoring_status where match_id = pg_temp.v('m')), 'Squad P13', 'status_view_shows_linked_player_name');
select tests.clear_authentication();

-- ── Expiry / takeover ──
update private.scoring_sessions set heartbeat_at = now() - interval '3 minutes' where match_id = pg_temp.v('m');
select tests.authenticate_as_anon();
select is((select count(*) from public.match_scoring_status where match_id = pg_temp.v('m')), 0::bigint, 'status_view_hides_expired_lock');
select tests.clear_authentication();
select tests.authenticate_as_persona('other_scorer');
select is(public.acquire_scoring_lock(pg_temp.v('m'), pg_temp.v('s2')) ->> 'held', 'true', 'expired_lock_can_be_taken');
select tests.clear_authentication();
select is((select holder_user_id from private.scoring_sessions where match_id = pg_temp.v('m')), tests.user_id('other_scorer'), 'takeover_records_new_holder');

select tests.authenticate_as_persona('scorer');
select throws_ok(format($$select public.renew_scoring_lock(%L, %L)$$, pg_temp.v('m'), pg_temp.v('s1')),
  'P0001', 'NOT_LOCK_HOLDER', 'renew_after_takeover_not_lock_holder');
select tests.clear_authentication();

-- ── Handover ──
select tests.authenticate_as_persona('other_scorer');
select throws_ok(format($$select public.request_handover(%L, %L)$$, pg_temp.v('m'), tests.user_id('coach')),
  'P0001', 'INVALID_INPUT', 'handover_only_to_scorer');
select tests.expect_error(format($$select public.request_handover(%L, %L)$$, pg_temp.v('m'), tests.user_id('player')), 'INVALID_INPUT');
select lives_ok(format($$select public.request_handover(%L, %L)$$, pg_temp.v('m'), tests.user_id('scorer')), 'holder_requests_handover');
select tests.clear_authentication();

-- Only the named target may accept.
select tests.authenticate_as_persona('admin');
select tests.expect_error(format($$select public.accept_handover(%L, gen_random_uuid())$$, pg_temp.v('m')), 'FORBIDDEN');
select tests.clear_authentication();

-- Non-holder cannot request handover.
select tests.authenticate_as_persona('scorer');
select tests.expect_error(format($$select public.request_handover(%L, %L)$$, pg_temp.v('m'), tests.user_id('admin')), 'NOT_LOCK_HOLDER');
select tests.clear_authentication();

-- Expired request (> 5 minutes).
update private.scoring_sessions set handover_requested_at = now() - interval '6 minutes' where match_id = pg_temp.v('m');
select tests.authenticate_as_persona('scorer');
select throws_ok(format($$select public.accept_handover(%L, %L)$$, pg_temp.v('m'), pg_temp.v('s1')),
  'P0001', 'INVALID_TRANSITION', 'accept_handover_expired_after_5_min');
select tests.clear_authentication();

-- Fresh request accepted: lock moves to the target's session.
update private.scoring_sessions set handover_requested_at = now() - interval '4 minutes' where match_id = pg_temp.v('m');
select tests.authenticate_as_persona('scorer');
select is(public.accept_handover(pg_temp.v('m'), pg_temp.v('s1')) ->> 'held', 'true', 'target_accepts_handover');
select tests.clear_authentication();
select is((select row(holder_user_id, session_id, handover_to)::text from private.scoring_sessions where match_id = pg_temp.v('m')),
  row(tests.user_id('scorer'), pg_temp.v('s1'), null::uuid)::text, 'handover_transfers_lock');

-- ── Release ──
select tests.authenticate_as_persona('scorer');
select public.release_scoring_lock(pg_temp.v('m'), pg_temp.v('s1'));
select tests.clear_authentication();
select is((select count(*) from private.scoring_sessions where match_id = pg_temp.v('m')), 0::bigint, 'holder_releases_lock');

-- ── Suspended club ──
update public.club_entitlements set billing_status = 'suspended';
select tests.authenticate_as_persona('scorer');
select throws_ok(format($$select public.acquire_scoring_lock(%L, %L)$$, pg_temp.v('m'), pg_temp.v('s1')),
  'P0001', 'CLUB_SUSPENDED', 'acquire_blocked_when_suspended');
select tests.clear_authentication();
update public.club_entitlements set billing_status = 'active';

-- ── Reaper cron ──
select isnt((select jobid from cron.job where jobname = 'scoring-session-reaper'), null, 'reaper_cron_registered');
select ok((select command ~ 'set_config\(''app\.source'', *''cron:scoring_session_reaper''' and schedule = '*/5 * * * *'
             from cron.job where jobname = 'scoring-session-reaper'), 'reaper_sets_app_source_every_5_min');

select tests.authenticate_as_persona('scorer');
select public.acquire_scoring_lock(pg_temp.v('m'), pg_temp.v('s1'));
select tests.clear_authentication();
update private.scoring_sessions set heartbeat_at = now() - interval '9 minutes' where match_id = pg_temp.v('m');
select private.reap_scoring_sessions();
select is((select count(*) from private.scoring_sessions where match_id = pg_temp.v('m')), 1::bigint, 'reaper_keeps_recent_sessions');
update private.scoring_sessions set heartbeat_at = now() - interval '11 minutes' where match_id = pg_temp.v('m');
select private.reap_scoring_sessions();
select is((select count(*) from private.scoring_sessions where match_id = pg_temp.v('m')), 0::bigint, 'reaper_deletes_stale_sessions');

-- Final review (12): deleting the user a handover is pending for clears the whole handover request.
select tests.create_user('handover_target');
insert into private.scoring_sessions (match_id, holder_user_id, session_id, handover_to, handover_requested_at)
values (pg_temp.v('m'), tests.user_id('scorer'), gen_random_uuid(), tests.user_id('handover_target'), now());
select lives_ok(format($$delete from auth.users where id = %L$$, tests.user_id('handover_target')),
  'delete_user_with_pending_handover');
select is((select row(handover_to, handover_requested_at)::text from private.scoring_sessions where match_id = pg_temp.v('m')),
  '(,)', 'pending_handover_cleared_on_user_delete');

select * from finish();
rollback;
