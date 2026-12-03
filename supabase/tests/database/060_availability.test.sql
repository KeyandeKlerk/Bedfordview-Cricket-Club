begin;
select plan(43);

select tests.make_persona('player');
select tests.make_persona('other_player');
select tests.make_persona('guardian');
select tests.make_persona('coach');
select tests.make_persona('admin');

create temp table notif_log (user_id uuid, type text, idempotency_key text);
grant select on notif_log to authenticated;
create or replace function private.notify(user_id uuid, type text, title text, body text, data jsonb, idempotency_key text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into pg_temp.notif_log values (notify.user_id, notify.type, notify.idempotency_key);
end $$;

create temp table t (k text primary key, v uuid);
grant select, insert on t to anon, authenticated;
insert into t values ('m', tests.seed_upcoming_match(11));
insert into t select 'season', season_id from public.matches where id = (select v from t where k = 'm');

create function pg_temp.rows_changed(sql text) returns bigint language plpgsql as $$
declare n bigint; begin execute sql; get diagnostics n = row_count; return n; end $$;
grant execute on all functions in schema pg_temp to anon, authenticated;

-- Windows: open (w1), second open (w2), closed (wc), created by postgres (notification trigger fires here).
insert into public.availability_windows (id, season_id, title, starts_on, ends_on, deadline) values
  ('00000000-0000-0000-0000-0000000a0001', (select v from t where k = 'season'), 'Open 1', current_date + 5, current_date + 6, now() + interval '3 days'),
  ('00000000-0000-0000-0000-0000000a0002', (select v from t where k = 'season'), 'Open 2', current_date + 12, current_date + 13, now() + interval '10 days'),
  ('00000000-0000-0000-0000-0000000a0003', (select v from t where k = 'season'), 'Closed', current_date - 5, current_date - 4, now() - interval '1 day');

select ok(exists (select 1 from notif_log where user_id = tests.user_id('player')
    and idempotency_key = 'availability_window:00000000-0000-0000-0000-0000000a0001:' || tests.user_id('player')),
  'window_creation_notifies_linked_player');
select ok(exists (select 1 from notif_log where user_id = tests.user_id('guardian')
    and idempotency_key = 'availability_window:00000000-0000-0000-0000-0000000a0001:' || tests.user_id('guardian')),
  'window_creation_notifies_guardian_of_junior');
select is((select count(*) from notif_log where user_id = tests.user_id('player') and idempotency_key like 'availability_window:00000000-0000-0000-0000-0000000a0001:%'),
  1::bigint, 'window_notification_once_per_user');

-- player_submits_own
select tests.authenticate_as_persona('player');
select lives_ok($$select public.submit_availability('00000000-0000-0000-0000-0000000a0001', tests.player_id('player'), 'available', 'ready')$$,
  'player_submits_own');
select is((select status || '/' || submitted_by::text from public.player_availability
            where window_id = '00000000-0000-0000-0000-0000000a0001' and player_id = tests.player_id('player')),
  'available/' || tests.user_id('player')::text, 'submitted_by_is_caller');
select lives_ok($$select public.submit_availability('00000000-0000-0000-0000-0000000a0001', tests.player_id('player'), 'tentative', null)$$,
  'player_updates_own_response');
select is((select status from public.player_availability
            where window_id = '00000000-0000-0000-0000-0000000a0001' and player_id = tests.player_id('player')),
  'tentative', 'update_applied');

-- other_player_cannot_submit
select tests.authenticate_as_persona('other_player');
select tests.expect_error($$select public.submit_availability('00000000-0000-0000-0000-0000000a0001', tests.player_id('player'), 'available', null)$$,
  'FORBIDDEN');
select tests.expect_error($$select public.submit_availability('00000000-0000-0000-0000-0000000a0001', tests.player_id('junior'), 'available', null)$$,
  'FORBIDDEN');

-- guardian_submits_for_unclaimed_dependant
select tests.authenticate_as_persona('guardian');
select lives_ok($$select public.submit_availability('00000000-0000-0000-0000-0000000a0001', tests.player_id('junior'), 'unavailable', 'exam')$$,
  'guardian_submits_for_unclaimed_dependant');
select is((select submitted_by from public.player_availability
            where window_id = '00000000-0000-0000-0000-0000000a0001' and player_id = tests.player_id('junior')),
  tests.user_id('guardian'), 'guardian_is_submitted_by');

-- after_deadline
select tests.authenticate_as_persona('player');
select tests.expect_error($$select public.submit_availability('00000000-0000-0000-0000-0000000a0003', tests.player_id('player'), 'available', null)$$,
  'DEADLINE_PASSED');
select tests.expect_error($$select public.submit_availability('00000000-0000-0000-0000-0000000a0001', tests.player_id('player'), 'maybe', null)$$,
  'INVALID_INPUT');

-- cannot_move_response_between_windows + submitted_by cannot be spoofed
select throws_ok($$update public.player_availability set window_id = '00000000-0000-0000-0000-0000000a0002'
  where player_id = tests.player_id('player')$$, '42501', null, 'column_grant_blocks_window_id_update');
select throws_ok($$update public.player_availability set submitted_by = tests.user_id('coach')
  where player_id = tests.player_id('player')$$, '42501', null, 'column_grant_blocks_submitted_by_update');
select throws_ok($$insert into public.player_availability (window_id, player_id, status, submitted_by)
  values ('00000000-0000-0000-0000-0000000a0002', tests.player_id('player'), 'available', tests.user_id('coach'))$$,
  '42501', null, 'column_grant_blocks_submitted_by_insert');
select lives_ok($$insert into public.player_availability (window_id, player_id, status)
  values ('00000000-0000-0000-0000-0000000a0002', tests.player_id('player'), 'available')$$, 'direct_insert_own_allowed');
select is((select submitted_by from public.player_availability
            where window_id = '00000000-0000-0000-0000-0000000a0002' and player_id = tests.player_id('player')),
  tests.user_id('player'), 'trigger_forces_submitted_by');

-- reliability visibility
select is((select count(*) from public.player_reliability where player_id = tests.player_id('player')), 1::bigint, 'reliability_visible_to_self');
select tests.authenticate_as_persona('other_player');
select is((select count(*) from public.player_reliability where player_id <> tests.player_id('other_player')), 0::bigint, 'reliability_hidden_from_other_player');
select tests.authenticate_as_persona('coach');
select cmp_ok((select count(*) from public.player_reliability), '>=', 2::bigint, 'reliability_visible_to_coach');
select tests.clear_authentication();
select tests.authenticate_as_anon();
select throws_ok($$select * from public.player_reliability$$, '42501', null, 'reliability_hidden_from_anon');
select tests.clear_authentication();

-- coach creates a window; players cannot; coach links a match to it
select tests.authenticate_as_persona('coach');
select lives_ok($$insert into public.availability_windows (season_id, title, starts_on, ends_on, deadline)
  values ((select v from t where k = 'season'), 'Coach window', current_date + 20, current_date + 21, now() + interval '15 days')$$,
  'coach_creates_window');
select lives_ok($$update public.matches set availability_window_id = '00000000-0000-0000-0000-0000000a0001'
  where id = (select v from t where k = 'm')$$, 'coach_links_match_to_window');
select tests.authenticate_as_persona('player');
select throws_ok($$insert into public.availability_windows (season_id, title, starts_on, ends_on, deadline)
  values ((select v from t where k = 'season'), 'Nope', current_date, current_date, now() + interval '1 day')$$,
  '42501', null, 'player_cannot_create_window');
select tests.clear_authentication();

-- guardian reads dependants; once the child claims their account the guardian can read but not act
select tests.authenticate_as_persona('guardian');
select is((select count(*) from public.player_availability where player_id = tests.player_id('junior')), 1::bigint, 'guardian_reads_dependant_availability');
select is((select count(*) from public.player_reliability where player_id = tests.player_id('junior')), 1::bigint, 'guardian_reads_dependant_reliability');
select tests.clear_authentication();
select tests.create_user('junior_claimant');
update public.players set user_id = tests.user_id('junior_claimant') where id = tests.player_id('junior');
select tests.authenticate_as_persona('guardian');
select tests.expect_error($$select public.submit_availability('00000000-0000-0000-0000-0000000a0002', tests.player_id('junior'), 'available', null)$$, 'FORBIDDEN');
select throws_ok($$insert into public.player_availability (window_id, player_id, status)
  values ('00000000-0000-0000-0000-0000000a0002', tests.player_id('junior'), 'available')$$, '42501', null, 'guardian_direct_insert_blocked_once_claimed');
select is((select count(*) from public.player_availability where player_id = tests.player_id('junior')), 1::bigint, 'guardian_still_reads_claimed_dependant_availability');
select tests.clear_authentication();

-- the guard trigger itself (reached as postgres, bypassing column grants)
select throws_ok($$update public.player_availability set window_id = '00000000-0000-0000-0000-0000000a0002'
  where window_id = '00000000-0000-0000-0000-0000000a0001' and player_id = tests.player_id('player')$$, '42501', 'window_id and player_id are immutable', 'guard_trigger_blocks_window_move');
select throws_ok($$update public.player_availability set player_id = tests.player_id('other_player')
  where window_id = '00000000-0000-0000-0000-0000000a0001' and player_id = tests.player_id('player')$$, '42501', 'window_id and player_id are immutable', 'guard_trigger_blocks_player_change');
update public.player_availability set note = 'admin tweak'
 where window_id = '00000000-0000-0000-0000-0000000a0001' and player_id = tests.player_id('player');
select is((select submitted_by from public.player_availability where window_id = '00000000-0000-0000-0000-0000000a0001' and player_id = tests.player_id('player')),
  tests.user_id('player'), 'guard_trigger_keeps_submitted_by_without_caller');

-- direct writes after the deadline
select tests.authenticate_as_persona('player');
select throws_ok($$insert into public.player_availability (window_id, player_id, status)
  values ('00000000-0000-0000-0000-0000000a0003', tests.player_id('player'), 'available')$$, '42501', null, 'direct_insert_after_deadline_denied');
select tests.clear_authentication();
insert into public.player_availability (window_id, player_id, status) values ('00000000-0000-0000-0000-0000000a0003', tests.player_id('player'), 'available');
select tests.authenticate_as_persona('player');
select is(pg_temp.rows_changed($q$update public.player_availability set status = 'unavailable'
   where window_id = '00000000-0000-0000-0000-0000000a0003' and player_id = tests.player_id('player')$q$),
  0::bigint, 'direct_update_after_deadline_changes_nothing');
select tests.clear_authentication();
select is((select status from public.player_availability where window_id = '00000000-0000-0000-0000-0000000a0003' and player_id = tests.player_id('player')),
  'available', 'closed_window_response_unchanged');

-- suspended club: RPC and direct writes are refused
update public.club_entitlements set billing_status = 'suspended';
select tests.authenticate_as_persona('player');
select tests.expect_error($$select public.submit_availability('00000000-0000-0000-0000-0000000a0001', tests.player_id('player'), 'available', null)$$, 'CLUB_SUSPENDED');
select is(pg_temp.rows_changed($q$update public.player_availability set status = 'available'
   where window_id = '00000000-0000-0000-0000-0000000a0001' and player_id = tests.player_id('player')$q$),
  0::bigint, 'suspended_direct_update_changes_nothing');
select tests.authenticate_as_persona('other_player');
select throws_ok($$insert into public.player_availability (window_id, player_id, status)
  values ('00000000-0000-0000-0000-0000000a0001', tests.player_id('other_player'), 'available')$$, '42501', null, 'suspended_direct_insert_denied');
select tests.clear_authentication();
update public.club_entitlements set billing_status = 'active';

-- reminders: window due within 24h; only non-responders are reminded; cron registered hourly
insert into public.availability_windows (id, season_id, title, starts_on, ends_on, deadline) values
  ('00000000-0000-0000-0000-0000000a0004', (select v from t where k = 'season'), 'Soon', current_date + 1, current_date + 2, now() + interval '5 hours');
insert into public.player_availability (window_id, player_id, status) values
  ('00000000-0000-0000-0000-0000000a0004', tests.player_id('player'), 'available');
delete from notif_log;
select private.send_availability_reminders();
select is((select count(*) from notif_log where type = 'availability_reminder' and user_id = tests.user_id('player')), 0::bigint, 'responder_not_reminded');
select ok(exists (select 1 from notif_log where type = 'availability_reminder' and user_id = tests.user_id('other_player')
  and idempotency_key = 'availability_reminder:00000000-0000-0000-0000-0000000a0004:' || tests.user_id('other_player')), 'non_responder_reminded_with_key');
select is((select count(*) from notif_log where idempotency_key like 'availability_reminder:00000000-0000-0000-0000-0000000a0001:%'), 0::bigint, 'far_deadline_not_reminded');
select ok(exists (select 1 from cron.job where jobname = 'availability-deadline-reminders' and schedule = '0 * * * *'
  and command like '%app.source%'), 'reminder_cron_registered');

select * from finish();
rollback;
