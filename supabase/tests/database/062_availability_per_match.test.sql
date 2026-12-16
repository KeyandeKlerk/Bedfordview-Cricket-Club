begin;
select plan(32);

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
insert into t values ('m1', tests.seed_upcoming_match(11));
insert into t values ('m2', tests.seed_upcoming_match(11));
insert into t values ('m3', tests.seed_upcoming_match(11));  -- never linked to a window
insert into t select 'season', season_id from public.matches where id = (select v from t where k = 'm1');

insert into public.availability_windows (id, season_id, title, starts_on, ends_on, deadline) values
  ('00000000-0000-0000-0000-0000000b0001', (select v from t where k = 'season'), 'Weekend', current_date + 5, current_date + 6, now() + interval '3 days'),
  ('00000000-0000-0000-0000-0000000b0002', (select v from t where k = 'season'), 'Other weekend', current_date + 12, current_date + 13, now() + interval '10 days'),
  ('00000000-0000-0000-0000-0000000b0003', (select v from t where k = 'season'), 'Closed weekend', current_date - 5, current_date - 4, now() - interval '1 day');
update public.matches set availability_window_id = '00000000-0000-0000-0000-0000000b0001'
 where id in (select v from t where k in ('m1', 'm2'));

create function pg_temp.rows_changed(sql text) returns bigint language plpgsql as $$
declare n bigint; begin execute sql; get diagnostics n = row_count; return n; end $$;
grant execute on all functions in schema pg_temp to anon, authenticated;

-- player answers each match differently
select tests.authenticate_as_persona('player');
select lives_ok($$select public.submit_match_availability('00000000-0000-0000-0000-0000000b0001', tests.player_id('player'),
  (select v from t where k = 'm1'), 'available', 'Saturday is fine')$$, 'player_answers_match_1');
select lives_ok($$select public.submit_match_availability('00000000-0000-0000-0000-0000000b0001', tests.player_id('player'),
  (select v from t where k = 'm2'), 'unavailable', 'away Sunday')$$, 'player_answers_match_2_differently');
select is((select string_agg(status, ',' order by status) from public.match_availability
            where player_id = tests.player_id('player')), 'available,unavailable', 'effective_answers_differ_per_match');
select is((select status from public.match_availability where player_id = tests.player_id('player')
            and match_id = (select v from t where k = 'm2')), 'unavailable', 'match_2_answer_is_unavailable');
select is((select submitted_by from public.player_availability where player_id = tests.player_id('player')
            and match_id = (select v from t where k = 'm1')), tests.user_id('player'), 'submitted_by_is_caller');
select lives_ok($$select public.submit_match_availability('00000000-0000-0000-0000-0000000b0001', tests.player_id('player'),
  (select v from t where k = 'm2'), 'tentative', null)$$, 'player_changes_a_match_answer');
select is((select count(*) from public.player_availability where player_id = tests.player_id('player')
            and match_id = (select v from t where k = 'm2')), 1::bigint, 'change_updates_in_place');

-- a match that is not in the window, or a missing window
select tests.expect_error($$select public.submit_match_availability('00000000-0000-0000-0000-0000000b0001', tests.player_id('player'),
  (select v from t where k = 'm3'), 'available', null)$$, 'NOT_FOUND');
select tests.expect_error($$select public.submit_match_availability('00000000-0000-0000-0000-0000000b0002', tests.player_id('player'),
  (select v from t where k = 'm1'), 'available', null)$$, 'NOT_FOUND');
select tests.expect_error($$select public.submit_match_availability(gen_random_uuid(), tests.player_id('player'),
  (select v from t where k = 'm1'), 'available', null)$$, 'NOT_FOUND');
select tests.expect_error($$select public.submit_match_availability('00000000-0000-0000-0000-0000000b0001', tests.player_id('player'),
  (select v from t where k = 'm1'), 'maybe', null)$$, 'INVALID_INPUT');

-- window-wide answer fills the matches without their own answer; a per-match answer still wins
select tests.authenticate_as_persona('other_player');
select lives_ok($$select public.submit_availability('00000000-0000-0000-0000-0000000b0001', tests.player_id('other_player'), 'available', null)$$,
  'window_wide_answer_still_works');
select is((select count(*) from public.match_availability where player_id = tests.player_id('other_player') and whole_window), 2::bigint,
  'window_wide_answer_covers_both_matches');
select lives_ok($$select public.submit_match_availability('00000000-0000-0000-0000-0000000b0001', tests.player_id('other_player'),
  (select v from t where k = 'm2'), 'unavailable', null)$$, 'override_one_match');
select is((select status || '/' || whole_window::text from public.match_availability
            where player_id = tests.player_id('other_player') and match_id = (select v from t where k = 'm2')),
  'unavailable/false', 'override_wins_for_that_match');
select is((select status || '/' || whole_window::text from public.match_availability
            where player_id = tests.player_id('other_player') and match_id = (select v from t where k = 'm1')),
  'available/true', 'other_match_keeps_window_wide_answer');
select lives_ok($$select public.submit_availability('00000000-0000-0000-0000-0000000b0001', tests.player_id('other_player'), 'tentative', null)$$,
  'new_window_wide_answer');
select is((select count(*) from public.player_availability where player_id = tests.player_id('other_player') and match_id is not null),
  0::bigint, 'window_wide_answer_clears_overrides');

-- role matrix: other player forbidden, guardian acts for the dependant only
select tests.expect_error($$select public.submit_match_availability('00000000-0000-0000-0000-0000000b0001', tests.player_id('player'),
  (select v from t where k = 'm1'), 'available', null)$$, 'FORBIDDEN');
select tests.authenticate_as_persona('guardian');
select lives_ok($$select public.submit_match_availability('00000000-0000-0000-0000-0000000b0001', tests.player_id('junior'),
  (select v from t where k = 'm1'), 'unavailable', 'exam')$$, 'guardian_answers_a_match_for_dependant');
select tests.expect_error($$select public.submit_match_availability('00000000-0000-0000-0000-0000000b0001', tests.player_id('player'),
  (select v from t where k = 'm1'), 'available', null)$$, 'FORBIDDEN');
select is((select count(*) from public.match_availability where player_id = tests.player_id('player')), 0::bigint, 'guardian_cannot_read_other_players_answers');
select tests.clear_authentication();

-- coach sees everyone's per-match answers; anon nothing
select tests.authenticate_as_persona('coach');
select is((select count(*) from public.match_availability where match_id = (select v from t where k = 'm1')), 3::bigint, 'coach_sees_all_match_1_answers');
select tests.clear_authentication();
select tests.authenticate_as_anon();
select throws_ok($$select * from public.match_availability$$, '42501', null, 'anon_cannot_read_match_availability');
select tests.clear_authentication();

-- guard: a match answer must be for a match linked to the window; match_id is immutable
select throws_ok($$insert into public.player_availability (window_id, player_id, match_id, status)
  values ('00000000-0000-0000-0000-0000000b0002', tests.player_id('player'), (select v from t where k = 'm1'), 'available')$$,
  '23514', 'match is not linked to this window', 'guard_blocks_match_from_another_window');
select throws_ok($$update public.player_availability set match_id = (select v from t where k = 'm2')
  where player_id = tests.player_id('player') and match_id = (select v from t where k = 'm1')$$,
  '42501', 'window_id and player_id are immutable', 'guard_blocks_match_move');

-- deadline and suspension
select tests.authenticate_as_persona('player');
select tests.expect_error($$select public.submit_match_availability('00000000-0000-0000-0000-0000000b0003', tests.player_id('player'),
  (select v from t where k = 'm1'), 'available', null)$$, 'DEADLINE_PASSED');
select tests.clear_authentication();
update public.club_entitlements set billing_status = 'suspended';
select tests.authenticate_as_persona('player');
select tests.expect_error($$select public.submit_match_availability('00000000-0000-0000-0000-0000000b0001', tests.player_id('player'),
  (select v from t where k = 'm1'), 'available', null)$$, 'CLUB_SUSPENDED');
select tests.clear_authentication();
update public.club_entitlements set billing_status = 'active';

-- reliability counts every match's effective answer (player: 1 available + 1 tentative; other_player: 2 tentative)
select tests.authenticate_as_persona('coach');
select is((select total_windows || '/' || available_count || '/' || tentative_count from public.player_reliability
            where player_id = tests.player_id('player') and season_id = (select v from t where k = 'season')), '2/1/1',
  'reliability_counts_per_match');
select is((select total_windows || '/' || tentative_count from public.player_reliability
            where player_id = tests.player_id('other_player') and season_id = (select v from t where k = 'season')), '2/2',
  'reliability_counts_window_wide_answer_for_each_match');
select tests.clear_authentication();

-- reminders: only players still missing an answer for some upcoming match in the window
update public.availability_windows set deadline = now() + interval '5 hours' where id = '00000000-0000-0000-0000-0000000b0001';
delete from public.player_availability where player_id = tests.player_id('other_player');
select tests.authenticate_as_persona('player');
select public.submit_match_availability('00000000-0000-0000-0000-0000000b0001', tests.player_id('player'),
  (select v from t where k = 'm2'), 'available', null);
select tests.clear_authentication();
delete from notif_log;
select private.send_availability_reminders();
select is((select count(*) from notif_log where type = 'availability_reminder' and user_id = tests.user_id('player')
   and idempotency_key like '%b0001%'), 0::bigint, 'fully_answered_player_not_reminded');
delete from public.player_availability where player_id = tests.player_id('player') and match_id = (select v from t where k = 'm2');
delete from notif_log;
select private.send_availability_reminders();
select is((select count(*) from notif_log where type = 'availability_reminder' and user_id = tests.user_id('player')
   and idempotency_key like '%b0001%'), 1::bigint, 'partly_answered_player_is_reminded');

select * from finish();
rollback;
