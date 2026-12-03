begin;
select plan(106);

select tests.make_persona('scorer');
select tests.make_persona('other_scorer');
select tests.make_persona('coach');
select tests.make_persona('admin');
select tests.make_persona('player');
update public.club_settings set short_name = 'BCC';
update public.club_entitlements set features = features - 'professional_scoring';

-- Fixtures (XI 11, 20 overs, club side = home, home wins the toss and bats):
--   u  undo + corrections (innings 1 in progress), then end_innings
--   r  win by runs (penalties, wide, bonus in innings 1)     w  loss by wickets
--   t  tie        n  no result        d  declaration        ab / ab2  abandonment
create temp table t (k text primary key, v uuid);
grant select, insert on t to anon, authenticated;
insert into t values ('u', tests.seed_upcoming_match(11)), ('r', tests.seed_upcoming_match(11)),
  ('w', tests.seed_upcoming_match(11)), ('t', tests.seed_upcoming_match(11)), ('n', tests.seed_upcoming_match(11)),
  ('d', tests.seed_upcoming_match(11)), ('ab', tests.seed_upcoming_match(11)), ('ab2', tests.seed_upcoming_match(11)),
  ('s1', '00000000-0000-0000-0000-000000000053'), ('linked', tests.create_user('linked_r'));
update public.players set user_id = (select v from t where k = 'linked')
 where id = tests.squad_player((select v from t where k = 'r'), 1);

-- Completion side effects are observed by swapping the stubs for loggers (rolled back with the test).
create temp table hook_log (kind text, match_id uuid, user_id uuid, idempotency_key text);
grant select on hook_log to authenticated;
create or replace function private.notify(user_id uuid, type text, title text, body text, data jsonb, idempotency_key text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into pg_temp.hook_log values ('notify', (notify.data ->> 'match_id')::uuid, notify.user_id, notify.idempotency_key);
end $$;
create or replace function private.on_match_completed(match_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into pg_temp.hook_log values ('on_match_completed', on_match_completed.match_id, null, null);
end $$;

create function pg_temp.v(key text) returns uuid language sql stable as $$ select v from t where k = key $$;
-- match_players id: side 'h' / 'a', batting order n.
create function pg_temp.p(key text, side text, n int) returns uuid language sql stable as $$
  select tests.match_player_id(pg_temp.v(key), case side when 'h' then 'home' else 'away' end::public.team_side, n)
$$;
create function pg_temp.i(key text, n int) returns uuid language sql stable as $$
  select id from public.innings where match_id = pg_temp.v(key) and innings_number = n
$$;
create function pg_temp.bs(key text, n int) returns text language sql stable as $$
  select case batting_side when 'home' then 'h' else 'a' end from public.innings where id = pg_temp.i(key, n)
$$;
-- Ball payload for innings n of match key: batting 1 facing batting 2, fielding 11 bowling, plus patch.
create function pg_temp.b(key text, n int, patch jsonb default '{}') returns jsonb language sql volatile as $$
  select jsonb_build_object('id', gen_random_uuid(), 'innings_id', pg_temp.i(key, n),
    'batter_id', pg_temp.p(key, pg_temp.bs(key, n), 1), 'non_striker_id', pg_temp.p(key, pg_temp.bs(key, n), 2),
    'bowler_id', pg_temp.p(key, case pg_temp.bs(key, n) when 'h' then 'a' else 'h' end, 11)) || patch
$$;
create function pg_temp.next_seq(key text, n int) returns int language sql stable as $$
  select coalesce(max(sequence_number), 0) + 1 from public.ball_events where innings_id = pg_temp.i(key, n)
$$;
create function pg_temp.rec(key text, n int, patch jsonb default '{}') returns public.ball_events language sql volatile as $$
  select public.record_ball(pg_temp.b(key, n, patch), pg_temp.next_seq(key, n), pg_temp.v('s1'))
$$;
-- Runs a statement; 'ok' or '<MESSAGE>:<reason>' (reason = DETAIL up to the first ':').
create function pg_temp.try(q text) returns text language plpgsql volatile as $$
declare d text;
begin
  execute q;
  return 'ok';
exception when others then
  get stacked diagnostics d = pg_exception_detail;
  return sqlerrm || ':' || split_part(coalesce(d, ''), ':', 1);
end $$;
create function pg_temp.fix(key text, id text, patch jsonb) returns text language sql volatile as $$
  select pg_temp.try(format('select public.correct_ball(%L, %L::jsonb, %L)', pg_temp.v(id), patch, pg_temp.v('s1')))
$$;
create function pg_temp.setup(key text) returns void language plpgsql volatile as $$
begin
  perform public.acquire_scoring_lock(pg_temp.v(key), pg_temp.v('s1'));
  perform public.start_match(pg_temp.v(key), tests.xi_json(pg_temp.v(key), true), tests.xi_json(pg_temp.v(key), false), 'home', 'bat');
  perform public.start_innings(pg_temp.v(key), 1, pg_temp.p(key, 'h', 1), pg_temp.p(key, 'h', 2), pg_temp.p(key, 'a', 11));
end $$;
create function pg_temp.start2(key text) returns uuid language sql volatile as $$
  select public.start_innings(pg_temp.v(key), 2, pg_temp.p(key, 'a', 1), pg_temp.p(key, 'a', 2), pg_temp.p(key, 'h', 11))
$$;
create function pg_temp.end_inn(key text, n int, reason text default 'Overs complete') returns void language sql volatile as $$
  select public.end_innings(pg_temp.i(key, n), reason, pg_temp.v('s1'))
$$;
create function pg_temp.complete(key text) returns jsonb language sql volatile as $$
  select public.complete_match(pg_temp.v(key), pg_temp.v('s1'))
$$;
create function pg_temp.result(key text) returns text language sql stable as $$
  select row(status, result_type, winning_side, margin_runs, margin_wickets, result_text)::text from public.matches where id = pg_temp.v(key)
$$;
create function pg_temp.opp(key text) returns text language sql stable as $$
  select o.canonical_name from public.matches m join public.opponents o on o.id = m.opponent_id where m.id = pg_temp.v(key)
$$;
create function pg_temp.seat(key text) returns bigint language sql stable security definer as $$
  select count(*) from private.scoring_sessions where match_id = pg_temp.v(key)
$$;
grant execute on all functions in schema pg_temp to anon, authenticated;

-- ── Shape ──
select ok(not has_function_privilege('anon', 'public.undo_last_ball(uuid, uuid)', 'execute')
  and not has_function_privilege('anon', 'public.correct_ball(uuid, jsonb, uuid)', 'execute')
  and not has_function_privilege('anon', 'public.end_innings(uuid, text, uuid)', 'execute')
  and not has_function_privilege('anon', 'public.declare_innings(uuid, uuid)', 'execute')
  and not has_function_privilege('anon', 'public.complete_match(uuid, uuid)', 'execute')
  and not has_function_privilege('anon', 'public.abandon_match(uuid, text)', 'execute'), 'completion_rpcs_not_anon');
select ok(not has_function_privilege('authenticated', 'private.validate_ball(public.ball_events, public.innings, public.matches, jsonb)', 'execute')
  and not has_function_privilege('authenticated', 'private.close_innings(uuid, public.innings_status, text, uuid)', 'execute'),
  'internal_helpers_not_client_executable');
select ok(not has_table_privilege('authenticated', 'private.undone_balls', 'select'), 'undone_balls_not_exposed');

select tests.authenticate_as_persona('scorer');
select pg_temp.setup(k) from unnest(array['u', 'r', 'w', 't', 'n', 'd', 'ab2']) k;

-- ── Undo ──
insert into t values ('u1', (pg_temp.rec('u', 1, '{"runs_off_bat": 1}')).id);
insert into t values ('u2', (pg_temp.rec('u', 1)).id);
insert into t values ('u3', (pg_temp.rec('u', 1)).id);
select is(public.undo_last_ball(pg_temp.i('u', 1), pg_temp.v('s1')), pg_temp.v('u3'), 'undo_returns_deleted_id');
select is((select array_agg(id order by sequence_number) from public.ball_events where innings_id = pg_temp.i('u', 1)),
  array[pg_temp.v('u1'), pg_temp.v('u2')], 'undo_removes_last_only');
select tests.clear_authentication();
select is((select innings_id from private.undone_balls where id = pg_temp.v('u3')), pg_temp.i('u', 1), 'undo_records_undone_id');
select tests.authenticate_as_persona('scorer');
-- Review Focus 2: an offline replay of the undone ball must not resurrect it.
select is(pg_temp.try(format('select public.record_ball(%L::jsonb, 3, %L)',
  pg_temp.b('u', 1, jsonb_build_object('id', pg_temp.v('u3'))), pg_temp.v('s1'))), 'INVALID_BALL:UNDONE', 'replay_after_undo_rejected');
select is(pg_temp.try(format('select public.record_ball(%L::jsonb, 57, %L)',
  pg_temp.b('u', 1, jsonb_build_object('id', pg_temp.v('u3'))), gen_random_uuid())), 'INVALID_BALL:UNDONE', 'replay_after_undo_rejected_before_lock_checks');
select is((select count(*) from public.ball_events where id = pg_temp.v('u3')), 0::bigint, 'undone_ball_not_resurrected');
select is((select sequence_number from public.record_ball(pg_temp.b('u', 1, jsonb_build_object('id', gen_random_uuid())), 3, pg_temp.v('s1'))),
  3, 'sequence_reused_after_undo');
select tests.expect_error(format('select public.undo_last_ball(%L, %L)', pg_temp.i('u', 1), gen_random_uuid()), 'NOT_LOCK_HOLDER');
select tests.clear_authentication();
select tests.authenticate_as_persona('other_scorer');
select tests.expect_error(format('select public.undo_last_ball(%L, %L)', pg_temp.i('u', 1), pg_temp.v('s1')), 'NOT_LOCK_HOLDER');
select tests.clear_authentication();
select tests.authenticate_as_persona('coach');
select tests.expect_error(format('select public.undo_last_ball(%L, %L)', pg_temp.i('u', 1), pg_temp.v('s1')), 'FORBIDDEN');
select tests.clear_authentication();
select tests.authenticate_as_persona('scorer');
select tests.expect_error(format('select public.undo_last_ball(%L, %L)', gen_random_uuid(), pg_temp.v('s1')), 'NOT_FOUND');

-- ── Corrections (in progress: lock holder) ──
select is((select row(runs_off_bat, is_boundary_four)::text
  from public.correct_ball(pg_temp.v('u1'), '{"runs_off_bat": 4, "is_boundary_four": true}', pg_temp.v('s1'))),
  '(4,t)', 'correct_ball_returns_corrected_row');
select is((select row(runs_off_bat, is_boundary_four, sequence_number)::text from public.ball_events where id = pg_temp.v('u1')),
  '(4,t,1)', 'correct_ball_applies_patch');
select is(pg_temp.fix('u', 'u1', '{"sequence_number": 9}'), 'INVALID_INPUT:Only these fields may be corrected', 'patch_sequence_rejected');
select is(pg_temp.fix('u', 'u1', '{"over_number": 3}'), 'INVALID_INPUT:Only these fields may be corrected', 'patch_over_rejected');
select is(pg_temp.fix('u', 'u1', jsonb_build_object('innings_id', pg_temp.i('r', 1))), 'INVALID_INPUT:Only these fields may be corrected', 'patch_innings_rejected');
select is(pg_temp.fix('u', 'u1', '{"id": "00000000-0000-0000-0000-000000000001"}'), 'INVALID_INPUT:Only these fields may be corrected', 'patch_id_rejected');
select is(pg_temp.fix('u', 'u1', '{"bogus": 1}'), 'INVALID_INPUT:Only these fields may be corrected', 'patch_unknown_key_rejected');
select is(pg_temp.fix('u', 'u1', '[1]'), 'INVALID_INPUT:patch must be a non-empty JSON object.', 'patch_must_be_object');
select is(pg_temp.fix('u', 'u1', '{"runs_off_bat": "lots"}'), 'INVALID_INPUT:patch contains a malformed value', 'patch_malformed_value');
-- The corrected ball itself is validated ...
select is(pg_temp.fix('u', 'u2', jsonb_build_object('dismissal_type', 'caught', 'dismissed_player_id', pg_temp.p('u', 'h', 5),
  'fielder_id', pg_temp.p('u', 'a', 3))), 'INVALID_BALL:dismissed_not_at_crease', 'correct_ball_validates_the_ball');
select is(pg_temp.fix('u', 'u2', '{"extras_type": "wide", "runs_off_bat": 2}'), 'INVALID_BALL:constraint', 'correct_ball_maps_constraints');
-- ... and so is every later ball against the corrected state: home 1 bowled on ball 1 but still batting after.
select is(pg_temp.fix('u', 'u1', jsonb_build_object('runs_off_bat', 0, 'is_boundary_four', false, 'dismissal_type', 'bowled',
  'dismissed_player_id', pg_temp.p('u', 'h', 1))), 'INVALID_BALL:batter_already_out', 'correct_ball_revalidates');
select is((select row(runs_off_bat, dismissal_type)::text from public.ball_events where id = pg_temp.v('u1')), '(4,)',
  'rejected_correction_changes_nothing');
select is(pg_temp.fix('u', 'u2', jsonb_build_object('bowler_id', pg_temp.p('u', 'h', 7))), 'INVALID_BALL:bowler_not_fielding_side',
  'correct_ball_bowler_must_field');
-- Over numbers are recomputed from sequence order: a ball corrected to a wide moves later balls back a slot.
select pg_temp.rec('u', 1);
select pg_temp.rec('u', 1);
select pg_temp.rec('u', 1);
insert into t values ('u8', (pg_temp.rec('u', 1, jsonb_build_object('bowler_id', pg_temp.p('u', 'a', 10)))).id);
select is((select row(over_number, ball_in_over)::text from public.ball_events where id = pg_temp.v('u8')), '(1,0)', 'over_before_correction');
select is(pg_temp.fix('u', 'u2', '{"extras_type": "wide", "extras_runs": 1}'), 'ok', 'correct_to_wide_accepted');
select is((select row(over_number, ball_in_over)::text from public.ball_events where id = pg_temp.v('u8')), '(0,6)', 'correct_ball_recomputes_overs');
select is(pg_temp.fix('u', 'u2', '{"extras_type": null, "extras_runs": 0}'), 'ok', 'correct_back_to_legal_accepted');
select is((select row(over_number, ball_in_over)::text from public.ball_events where id = pg_temp.v('u8')), '(1,0)', 'correct_ball_recomputes_overs_back');
-- A correction that would make a later ball break a bowling rule: away 10 would then bowl overs 0 and 1.
select is(pg_temp.fix('u', 'u2', jsonb_build_object('bowler_id', pg_temp.p('u', 'a', 10))), 'INVALID_BALL:bowler_consecutive_overs',
  'correct_ball_revalidates_bowling_rules');
select is(pg_temp.fix('u', 'u2', '{"shot_type": "drive"}'), 'FEATURE_DISABLED:This feature is not included in the club''s plan.', 'correct_tier2_needs_feature');
select is(pg_temp.fix('u', 'u2', '{"commentary": "Played and missed."}'), 'ok', 'correct_commentary');
-- Second fielder is a dismissal field: the last ball becomes a two-fielder run-out of the non-striker.
select is(pg_temp.fix('u', 'u8', jsonb_build_object('dismissal_type', 'run_out', 'dismissed_player_id', pg_temp.p('u', 'h', 2),
  'fielder_id', pg_temp.p('u', 'a', 3), 'fielder2_id', pg_temp.p('u', 'a', 4))), 'ok', 'correct_two_fielder_run_out');
select is((select row(dismissal_type, dismissed_player_id, fielder_id, fielder2_id)::text from public.ball_events where id = pg_temp.v('u8')),
  row('run_out', pg_temp.p('u', 'h', 2), pg_temp.p('u', 'a', 3), pg_temp.p('u', 'a', 4))::text, 'two_fielder_run_out_stored');
select is(pg_temp.fix('u', 'u8', jsonb_build_object('fielder2_id', null, 'fielder2_substitute_name', 'Sub fielder')), 'ok',
  'correct_second_fielder_substitute');
select is(pg_temp.fix('u', 'u8', jsonb_build_object('fielder2_id', pg_temp.p('u', 'h', 5), 'fielder2_substitute_name', null)),
  'INVALID_BALL:fielder_not_fielding_side', 'second_fielder_revalidated');
-- A replay of a corrected ball returns the corrected row (no resurrection of the original values).
select is((select runs_off_bat from public.record_ball(pg_temp.b('u', 1, jsonb_build_object('id', pg_temp.v('u1'), 'runs_off_bat', 1)), 1, pg_temp.v('s1'))),
  4, 'replay_after_correction_returns_corrected_row');
select tests.expect_error(format($$select public.correct_ball(%L, '{"runs_off_bat": 2}', %L)$$, pg_temp.v('u2'), gen_random_uuid()), 'NOT_LOCK_HOLDER');
select tests.expect_error(format($$select public.correct_ball(%L, '{"runs_off_bat": 2}', %L)$$, gen_random_uuid(), pg_temp.v('s1')), 'NOT_FOUND');
select tests.clear_authentication();
select tests.authenticate_as_persona('other_scorer');
select tests.expect_error(format($$select public.correct_ball(%L, '{"runs_off_bat": 2}', %L)$$, pg_temp.v('u2'), pg_temp.v('s1')), 'NOT_LOCK_HOLDER');
select tests.clear_authentication();
select tests.authenticate_as_persona('coach');
select tests.expect_error(format($$select public.correct_ball(%L, '{"runs_off_bat": 2}', %L)$$, pg_temp.v('u2'), pg_temp.v('s1')), 'FORBIDDEN');
select tests.clear_authentication();
select tests.authenticate_as_persona('scorer');

-- ── End innings ──
select tests.expect_error(format('select public.end_innings(%L, %L, %L)', pg_temp.i('u', 1), '  ', pg_temp.v('s1')), 'INVALID_INPUT');
select tests.expect_error(format('select public.end_innings(%L, %L, %L)', pg_temp.i('u', 1), repeat('x', 201), pg_temp.v('s1')), 'INVALID_INPUT');
select tests.expect_error(format('select public.end_innings(%L, %L, %L)', pg_temp.i('u', 1), 'Rain', gen_random_uuid()), 'NOT_LOCK_HOLDER');
select tests.expect_error(format('select public.complete_match(%L, %L)', pg_temp.v('u'), pg_temp.v('s1')), 'INVALID_TRANSITION');
select lives_ok(format('select public.end_innings(%L, %L, %L)', pg_temp.i('u', 1), 'Rain stopped play', pg_temp.v('s1')), 'end_innings_succeeds');
select is((select row(status, end_reason)::text from public.innings where id = pg_temp.i('u', 1)), '(completed,"Rain stopped play")',
  'end_innings_persists_reason');
select is((select status::text from public.matches where id = pg_temp.v('u')), 'innings_break', 'end_innings_starts_innings_break');
select is((select row(status, batting_side, target)::text from public.innings where id = pg_temp.i('u', 2)), '(pending,away,5)',
  'end_innings_creates_next_innings_with_target');
select tests.expect_error(format('select public.end_innings(%L, %L, %L)', pg_temp.i('u', 1), 'Again', pg_temp.v('s1')), 'INNINGS_NOT_IN_PROGRESS');
select tests.expect_error(format('select public.undo_last_ball(%L, %L)', pg_temp.i('u', 1), pg_temp.v('s1')), 'INNINGS_NOT_IN_PROGRESS');
select tests.expect_error(format('select public.record_ball(%L::jsonb, %s, %L)', pg_temp.b('u', 1), pg_temp.next_seq('u', 1), pg_temp.v('s1')),
  'INNINGS_NOT_IN_PROGRESS');
-- A correction to the completed first innings re-derives the chase target.
select is(pg_temp.fix('u', 'u1', '{"runs_off_bat": 6, "is_boundary_four": false, "is_boundary_six": true}'), 'ok', 'correct_completed_innings_in_live_match');
select is((select target from public.innings where id = pg_temp.i('u', 2)), 7, 'correction_updates_next_target');
select is((select pg_temp.start2('u')), pg_temp.i('u', 2), 'start_innings_adopts_pending_innings');
select is((select row(status, target)::text from public.innings where id = pg_temp.i('u', 2)), '(in_progress,7)', 'started_innings_keeps_target');
select is((select status::text from public.matches where id = pg_temp.v('u')), 'in_progress', 'start_innings_ends_break');

-- ── Win by runs, target with penalties and bonus runs ──
select pg_temp.rec('r', 1, '{"runs_off_bat": 4, "is_boundary_four": true}');
select pg_temp.rec('r', 1, '{"extras_type": "wide", "extras_runs": 1}');
select pg_temp.rec('r', 1, '{"extras_type": "penalty", "extras_runs": 5, "is_non_delivery": true, "penalty_reason": "fake fielding"}');
select pg_temp.rec('r', 1, '{"extras_type": "penalty", "extras_runs": 5, "is_non_delivery": true, "penalty_to_fielding": true, "penalty_reason": "pitch damage"}');
select tests.clear_authentication();
update public.innings set bonus_runs = 3 where id = pg_temp.i('r', 1);
select is(private.innings_runs(pg_temp.i('r', 1)), 13, 'innings_runs_bat_extras_penalty_bonus');
select tests.authenticate_as_persona('scorer');
select pg_temp.end_inn('r', 1);
select is((select target from public.innings where id = pg_temp.i('r', 2)), 14, 'target_includes_bonus_runs');
select pg_temp.start2('r');
insert into t values ('r2a', (pg_temp.rec('r', 2, '{"runs_off_bat": 6, "is_boundary_six": true}')).id);
insert into t values ('r2b', (pg_temp.rec('r', 2, '{"runs_off_bat": 2}')).id);
select pg_temp.end_inn('r', 2, 'Overs complete');
select is((select status::text from public.matches where id = pg_temp.v('r')), 'in_progress', 'last_innings_end_no_break');
select tests.expect_error(format('select public.start_innings(%L, 3, %L, %L, %L)', pg_temp.v('r'), pg_temp.p('r', 'h', 1),
  pg_temp.p('r', 'h', 2), pg_temp.p('r', 'a', 11)), 'INVALID_TRANSITION');
select is((select count(*) from public.innings where match_id = pg_temp.v('r')), 2::bigint, 'no_third_innings_in_limited_overs_match');
select is(pg_temp.complete('r') ->> 'result_type', 'win', 'complete_match_returns_result');
select is(pg_temp.result('r'), '(completed,win,home,5,,"BCC won by 5 runs")', 'complete_match_win_by_runs');
select is(pg_temp.seat('r'), 0::bigint, 'complete_match_releases_session');
select is((select count(*) from pg_temp.hook_log where kind = 'on_match_completed' and match_id = pg_temp.v('r')), 1::bigint,
  'complete_match_calls_on_match_completed');
select is((select array_agg(row(user_id, idempotency_key)::text) from pg_temp.hook_log where kind = 'notify' and match_id = pg_temp.v('r')),
  array[row(pg_temp.v('linked'), 'match_completed:' || pg_temp.v('r') || ':' || pg_temp.v('linked'))::text],
  'complete_match_notifies_linked_club_players');
select tests.expect_error(format('select public.record_ball(%L::jsonb, %s, %L)', pg_temp.b('r', 2), pg_temp.next_seq('r', 2), pg_temp.v('s1')),
  'INNINGS_NOT_IN_PROGRESS');
select tests.expect_error(format('select public.undo_last_ball(%L, %L)', pg_temp.i('r', 2), pg_temp.v('s1')), 'INNINGS_NOT_IN_PROGRESS');
select tests.expect_error(format('select public.abandon_match(%L, %L)', pg_temp.v('r'), 'Late'), 'INVALID_TRANSITION');

-- ── Post-completion corrections: admin only, flagged, result recomputed ──
select tests.expect_error(format($$select public.correct_ball(%L, '{"runs_off_bat": 0}', %L)$$, pg_temp.v('r2b'), pg_temp.v('s1')), 'FORBIDDEN');
select tests.clear_authentication();
select tests.authenticate_as_persona('admin');
select is((select runs_off_bat from public.correct_ball(pg_temp.v('r2b'), '{"runs_off_bat": 0}', null)), 0, 'post_completion_correction_admin_only');
select is(current_setting('app.source', true), 'rpc:correct_ball_post_completion', 'post_completion_correction_flagged_in_audit_source');
select is(pg_temp.result('r'), '(completed,win,home,7,,"BCC won by 7 runs")', 'post_completion_correction_recomputes_result');
select is(pg_temp.try(format($$select public.correct_ball(%L, %L::jsonb, null)$$, pg_temp.v('r2a'),
  jsonb_build_object('batter_id', pg_temp.p('r', 'h', 3)))), 'INVALID_BALL:batter_not_batting_side', 'post_completion_correction_revalidates');
select tests.clear_authentication();

-- ── Loss by wickets ──
select tests.authenticate_as_persona('scorer');
select pg_temp.rec('w', 1, '{"runs_off_bat": 6, "is_boundary_six": true}');
select pg_temp.rec('w', 1, '{"runs_off_bat": 4, "is_boundary_four": true}');
select pg_temp.end_inn('w', 1);
select pg_temp.start2('w');
select pg_temp.rec('w', 2, jsonb_build_object('dismissal_type', 'bowled', 'dismissed_player_id', pg_temp.p('w', 'a', 1)));
select pg_temp.rec('w', 2, jsonb_build_object('batter_id', pg_temp.p('w', 'a', 3), 'runs_off_bat', 6, 'is_boundary_six', true));
select pg_temp.rec('w', 2, jsonb_build_object('batter_id', pg_temp.p('w', 'a', 3), 'runs_off_bat', 6, 'is_boundary_six', true));
select pg_temp.end_inn('w', 2, 'Target reached');
select pg_temp.complete('w');
select is(pg_temp.result('w'), row('completed', 'loss', 'away', null, 9, pg_temp.opp('w') || ' won by 9 wickets')::text, 'complete_match_win_by_wickets');

-- ── Tie ──
select pg_temp.rec('t', 1, '{"runs_off_bat": 4, "is_boundary_four": true}');
select pg_temp.end_inn('t', 1);
select pg_temp.start2('t');
select pg_temp.rec('t', 2, '{"runs_off_bat": 3}');
select pg_temp.rec('t', 2, '{"runs_off_bat": 1}');
select pg_temp.end_inn('t', 2);
select pg_temp.complete('t');
select is(pg_temp.result('t'), '(completed,tie,,,,"Match tied")', 'complete_match_tie');
-- Defensive: a stray third innings in a 2-innings match (written behind the RPCs' back) is ignored.
select tests.clear_authentication();
insert into public.innings (match_id, innings_number, batting_side, status) values (pg_temp.v('t'), 3, 'home', 'completed');
insert into public.ball_events (innings_id, match_id, sequence_number, over_number, ball_in_over, batter_id, non_striker_id, bowler_id,
  runs_off_bat, is_boundary_six)
values (pg_temp.i('t', 3), pg_temp.v('t'), 1, 0, 0, pg_temp.p('t', 'h', 1), pg_temp.p('t', 'h', 2), pg_temp.p('t', 'a', 11), 6, true);
select is(private.match_result(pg_temp.v('t')) ->> 'result_text', 'Match tied', 'match_result_ignores_innings_beyond_format');
select tests.authenticate_as_persona('scorer');

-- ── No result: the second innings never got a legal ball ──
select pg_temp.rec('n', 1, '{"runs_off_bat": 2}');
select pg_temp.end_inn('n', 1);
select pg_temp.start2('n');
select pg_temp.rec('n', 2, '{"extras_type": "wide", "extras_runs": 1}');
select pg_temp.end_inn('n', 2, 'Rain');
select pg_temp.complete('n');
select is(pg_temp.result('n'), '(completed,no_result,,,,"No result")', 'complete_match_no_result');

-- ── Declaration ──
select pg_temp.rec('d', 1, '{"runs_off_bat": 2}');
select tests.expect_error(format('select public.declare_innings(%L, %L)', pg_temp.i('d', 1), gen_random_uuid()), 'NOT_LOCK_HOLDER');
select lives_ok(format('select public.declare_innings(%L, %L)', pg_temp.i('d', 1), pg_temp.v('s1')), 'declare_innings_succeeds');
select is((select status::text from public.innings where id = pg_temp.i('d', 1)), 'declared', 'declare_innings_status');
select is((select row(m.status, i.target)::text from public.matches m join public.innings i on i.match_id = m.id and i.innings_number = 2
  where m.id = pg_temp.v('d')), '(innings_break,3)', 'declare_innings_sets_break_and_target');
select tests.expect_error(format('select public.declare_innings(%L, %L)', pg_temp.i('d', 1), pg_temp.v('s1')), 'INNINGS_NOT_IN_PROGRESS');
-- A never-started next innings does not block completion; it is removed.
select is(pg_temp.complete('d') ->> 'result_type', 'no_result', 'complete_after_one_innings_is_no_result');
select is((select count(*) from public.innings where match_id = pg_temp.v('d')), 1::bigint, 'complete_removes_unstarted_innings');

-- ── Abandonment ──
select tests.clear_authentication();
select tests.authenticate_as_persona('player');
select tests.expect_error(format('select public.abandon_match(%L, %L)', pg_temp.v('ab'), 'Rain'), 'FORBIDDEN');
select tests.clear_authentication();
select tests.authenticate_as_persona('coach');
select tests.expect_error(format('select public.abandon_match(%L, %L)', pg_temp.v('ab'), ''), 'INVALID_INPUT');
select lives_ok(format('select public.abandon_match(%L, %L)', pg_temp.v('ab'), 'Waterlogged outfield'), 'coach_abandons_upcoming_match');
select is((select row(status, result_type, winning_side, margin_runs, margin_wickets)::text from public.matches where id = pg_temp.v('ab')),
  '(abandoned,abandoned,,,)', 'abandon_match_structured_result');
select ok((select result_text from public.matches where id = pg_temp.v('ab')) like '%Waterlogged outfield%', 'abandon_match_text_has_reason');
select tests.expect_error(format('select public.abandon_match(%L, %L)', pg_temp.v('ab'), 'Again'), 'INVALID_TRANSITION');
select tests.clear_authentication();
select tests.authenticate_as_persona('scorer');
select pg_temp.rec('ab2', 1, '{"runs_off_bat": 1}');
select lives_ok(format('select public.abandon_match(%L, %L)', pg_temp.v('ab2'), 'Bad light'), 'scorer_abandons_live_match');
select is(pg_temp.seat('ab2'), 0::bigint, 'abandon_releases_session');
select is((select status::text from public.innings where id = pg_temp.i('ab2', 1)), 'completed', 'abandon_closes_live_innings');
select tests.expect_error(format('select public.record_ball(%L::jsonb, 2, %L)', pg_temp.b('ab2', 1), pg_temp.v('s1')), 'INNINGS_NOT_IN_PROGRESS');
select tests.clear_authentication();

-- ── Suspended club ──
update public.club_entitlements set billing_status = 'suspended';
select tests.authenticate_as_persona('scorer');
select tests.expect_error(format('select public.end_innings(%L, %L, %L)', pg_temp.i('u', 2), 'Rain', pg_temp.v('s1')), 'CLUB_SUSPENDED');
select tests.expect_error(format('select public.undo_last_ball(%L, %L)', pg_temp.i('u', 2), pg_temp.v('s1')), 'CLUB_SUSPENDED');
select tests.expect_error(format($$select public.correct_ball(%L, '{"runs_off_bat": 1}', %L)$$, pg_temp.v('u2'), pg_temp.v('s1')), 'CLUB_SUSPENDED');
select tests.expect_error(format('select public.complete_match(%L, %L)', pg_temp.v('u'), pg_temp.v('s1')), 'CLUB_SUSPENDED');
select tests.expect_error(format('select public.abandon_match(%L, %L)', pg_temp.v('u'), 'Rain'), 'CLUB_SUSPENDED');
select tests.clear_authentication();
update public.club_entitlements set billing_status = 'active';

-- No direct writes to the result columns or innings.
select tests.authenticate_as_persona('admin');
select throws_ok(format($$update public.innings set status = 'completed' where id = %L$$, pg_temp.i('u', 2)), '42501', null, 'no_direct_innings_update');
select tests.clear_authentication();

select * from finish();
rollback;
