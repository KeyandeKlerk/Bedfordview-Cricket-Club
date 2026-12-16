begin;
select plan(71);
update public.club_settings set junior_display = 'first_name_initial';

select tests.make_persona('scorer');
select tests.make_persona('coach');
select tests.make_persona('admin');

-- ── Rule functions: rows mirror supabase/tests/fixtures/cricket_rules.json (same names) ──
with fx(name, extras_type, is_non_delivery, dismissal_type, runs_off_bat, extras_runs, noball_runs_type,
        legal, ball_faced, team_wicket, bowler_wicket, bowler_runs, breaks_maiden) as (values
  ('dot', null, false, null, 0, 0, null, true, true, false, false, 0, false),
  ('single', null, false, null, 1, 0, null, true, true, false, false, 1, true),
  ('four', null, false, null, 4, 0, null, true, true, false, false, 4, true),
  ('wide_0', 'wide', false, null, 0, 1, null, false, false, false, false, 1, true),
  ('wide_2', 'wide', false, null, 0, 3, null, false, false, false, false, 3, true),
  ('no_ball_4_bat', 'no_ball', false, null, 4, 1, 'bat', false, true, false, false, 5, true),
  ('no_ball_2_byes', 'no_ball', false, null, 0, 3, 'bye', false, true, false, false, 1, true),
  ('bye_1', 'bye', false, null, 0, 1, null, true, true, false, false, 0, false),
  ('leg_bye_4', 'leg_bye', false, null, 0, 4, null, true, true, false, false, 0, false),
  ('penalty_5', 'penalty', true, null, 0, 5, null, false, false, false, false, 0, false),
  ('retired_hurt', null, true, 'retired_hurt', 0, 0, null, false, false, false, false, 0, false),
  ('retired_out', null, true, 'retired_out', 0, 0, null, false, false, true, false, 0, false),
  ('bowled', null, false, 'bowled', 0, 0, null, true, true, true, true, 0, false),
  ('caught', null, false, 'caught', 0, 0, null, true, true, true, true, 0, false),
  ('run_out_off_wide', 'wide', false, 'run_out', 0, 1, null, false, false, true, false, 1, true),
  ('wide_stumped', 'wide', false, 'stumped', 0, 1, null, false, false, true, true, 1, true),
  ('wide_hit_wicket', 'wide', false, 'hit_wicket', 0, 1, null, false, false, true, true, 1, true),
  ('no_ball_run_out', 'no_ball', false, 'run_out', 0, 1, null, false, true, true, false, 1, true)
)
select is(
  row(
    private.is_legal_delivery(fx.extras_type::public.extras_type, fx.is_non_delivery),
    private.counts_as_ball_faced(fx.extras_type::public.extras_type, fx.is_non_delivery),
    private.is_team_wicket(fx.dismissal_type::public.dismissal_type),
    private.is_bowler_wicket(fx.dismissal_type::public.dismissal_type),
    private.bowler_runs(fx.extras_type::public.extras_type, fx.runs_off_bat, fx.extras_runs, fx.noball_runs_type),
    private.breaks_maiden(fx.extras_type::public.extras_type, fx.runs_off_bat, fx.noball_runs_type)
  )::text,
  row(fx.legal, fx.ball_faced, fx.team_wicket, fx.bowler_wicket, fx.bowler_runs, fx.breaks_maiden)::text,
  'rule_' || fx.name
) from fx;

select ok(has_function_privilege('anon', 'private.is_legal_delivery(public.extras_type, boolean)', 'execute'), 'anon_can_execute_rule_functions');

-- ── Reference + match data (as postgres) ──
insert into public.seasons (id, name, start_date, end_date) values ('00000000-0000-0000-0000-0000000000a1', 'S', '2026-01-01', '2026-12-31');
insert into public.competitions (id, name, season_id, overs_per_innings, xi_size, last_man_stands, max_overs_per_bowler, match_format)
  values ('00000000-0000-0000-0000-0000000000b1', 'C', '00000000-0000-0000-0000-0000000000a1', 15, 9, true, 3, 'club');
insert into public.opponents (id, canonical_name) values ('00000000-0000-0000-0000-0000000000c1', 'Opp CC');
insert into public.grounds (id, name) values ('00000000-0000-0000-0000-0000000000d1', 'G');

insert into public.matches (id, season_id, competition_id, opponent_id, match_date)
  values ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000c1', now() + interval '1 day'),
         ('00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000c1', now() - interval '1 day');
update public.matches set status = 'completed' where id = '00000000-0000-0000-0000-000000000002';

select is((select row(overs_per_innings, xi_size, last_man_stands, max_overs_per_bowler, match_format, scoring_mode, status)::text
             from public.matches where id = '00000000-0000-0000-0000-000000000001'),
          row(15, 9, true, 3, 'club'::public.match_format, 'club', 'upcoming'::public.match_status)::text,
          'match_defaults_copied_from_competition_and_club');

insert into public.innings (id, match_id, innings_number, batting_side)
  values ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-000000000001', 1, 'home'),
         ('00000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-000000000002', 1, 'home');
insert into public.match_players (id, match_id, side, display_name, batting_order) values
  ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-000000000001', 'home', 'Bat One', 1),
  ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-000000000001', 'home', 'Bat Two', 2),
  ('00000000-0000-0000-0000-0000000000f3', '00000000-0000-0000-0000-000000000001', 'away', 'Bowler', 1);
select tests.make_persona('player');
select tests.make_persona('guardian');
insert into public.match_players (id, match_id, side, player_id) values
  ('00000000-0000-0000-0000-0000000000f4', '00000000-0000-0000-0000-000000000001', 'home', tests.player_id('junior')),
  ('00000000-0000-0000-0000-0000000000f5', '00000000-0000-0000-0000-000000000001', 'home', tests.player_id('player'));

-- helper: a ball insert statement with overrides (columns after the fixed ones)
create function pg_temp.ball(seq int, cols text default '', vals text default '') returns text language sql as $f$
  select format($q$insert into public.ball_events (id, innings_id, match_id, sequence_number, over_number, ball_in_over,
      batter_id, non_striker_id, bowler_id%s) values (gen_random_uuid(), '00000000-0000-0000-0000-0000000000e1',
      '00000000-0000-0000-0000-000000000001', %s, 0, 0, '00000000-0000-0000-0000-0000000000f1',
      '00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000f3'%s)$q$, cols, seq, vals);
$f$;

create function pg_temp.rows_affected(stmt text) returns bigint language plpgsql as $f$
declare n bigint; begin execute stmt; get diagnostics n = row_count; return n; end; $f$;
grant execute on function pg_temp.ball(int, text, text), pg_temp.rows_affected(text) to public;
select lives_ok(pg_temp.ball(1), 'plain_ball_accepted');
select throws_ok(pg_temp.ball(1), '23505', null, 'duplicate_sequence_rejected');
select throws_ok(
  $q$insert into public.ball_events (innings_id, match_id, sequence_number, over_number, ball_in_over, batter_id, non_striker_id, bowler_id)
     values ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-000000000001', 2, 0, 0,
       '00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000f3')$q$,
  '23514', null, 'batter_equals_non_striker_rejected');
select throws_ok(
  $q$insert into public.ball_events (innings_id, match_id, sequence_number, over_number, ball_in_over, batter_id, non_striker_id, bowler_id)
     values ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-000000000002', 3, 0, 0,
       '00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000f3')$q$,
  'P0001', 'INVALID_BALL', 'ball_innings_match_mismatch_rejected');
select throws_ok(pg_temp.ball(4, ', extras_type, extras_runs, runs_off_bat', ', ''wide'', 1, 2'), '23514', null, 'wide_with_bat_runs_rejected');
select lives_ok(pg_temp.ball(5, ', extras_type, extras_runs', ', ''wide'', 1'), 'wide_accepted');
select throws_ok(pg_temp.ball(6, ', dismissal_type, dismissed_player_id', ', ''caught'', ''00000000-0000-0000-0000-0000000000f1'''), '23514', null, 'caught_without_fielder_rejected');
select lives_ok(pg_temp.ball(7, ', dismissal_type, dismissed_player_id, fielder_substitute_name', ', ''caught'', ''00000000-0000-0000-0000-0000000000f1'', ''Sub'''), 'caught_with_substitute_fielder_accepted');
select throws_ok($q$insert into public.match_players (match_id, side, player_id, display_name)
  values ('00000000-0000-0000-0000-000000000001', 'home', tests.player_id('player'), 'Typed Name')$q$, '23514', null, 'club_player_with_display_name_rejected');
select throws_ok(pg_temp.ball(8, ', runs_off_bat', ', 8'), '23514', null, 'runs_off_bat_above_7_rejected');
select throws_ok(pg_temp.ball(9, ', runs_off_bat', ', -1'), '23514', null, 'negative_bat_runs_rejected');
select throws_ok(pg_temp.ball(10, ', extras_runs', ', 8'), '23514', null, 'extras_runs_above_7_rejected');
select throws_ok(pg_temp.ball(11, ', extras_runs', ', 1'), '23514', null, 'extras_runs_without_type_rejected');
select throws_ok(pg_temp.ball(12, ', extras_type, extras_runs', ', ''penalty'', 5'), '23514', null, 'penalty_must_be_non_delivery');
select lives_ok(pg_temp.ball(13, ', extras_type, extras_runs, is_non_delivery', ', ''penalty'', 5, true'), 'penalty_non_delivery_accepted');
select throws_ok(pg_temp.ball(14, ', extras_type, extras_runs, noball_runs_type', ', ''wide'', 1, ''bye'''), '23514', null, 'noball_runs_type_only_with_no_ball');
select lives_ok(pg_temp.ball(15, ', extras_type, extras_runs, noball_runs_type', ', ''no_ball'', 3, ''bye'''), 'no_ball_with_byes_accepted');
select throws_ok(pg_temp.ball(16, ', is_boundary_four, runs_off_bat', ', true, 3'), '23514', null, 'boundary_four_requires_four_runs');
select throws_ok(pg_temp.ball(17, ', pitch_length', ', ''banana'''), '23514', null, 'tier2_pitch_length_checked');
select throws_ok(pg_temp.ball(18, ', extras_type, extras_runs, dismissal_type, dismissed_player_id', ', ''bye'', 1, ''bowled'', ''00000000-0000-0000-0000-0000000000f1'''), '23514', null, 'bowled_on_bye_rejected');

select lives_ok(pg_temp.ball(19, ', extras_type, extras_runs, dismissal_type, dismissed_player_id, fielder_substitute_name', ', ''wide'', 1, ''stumped'', ''00000000-0000-0000-0000-0000000000f1'', ''Sub'''), 'wide_stumped_accepted');
select lives_ok(pg_temp.ball(20, ', extras_type, extras_runs, dismissal_type, dismissed_player_id', ', ''wide'', 1, ''hit_wicket'', ''00000000-0000-0000-0000-0000000000f1'''), 'wide_hit_wicket_accepted');
select lives_ok(pg_temp.ball(21, ', extras_type, extras_runs, dismissal_type, dismissed_player_id, fielder_substitute_name', ', ''no_ball'', 1, ''run_out'', ''00000000-0000-0000-0000-0000000000f1'', ''Sub'''), 'no_ball_run_out_accepted');
select throws_ok(pg_temp.ball(22, ', extras_type, extras_runs, dismissal_type, dismissed_player_id', ', ''no_ball'', 1, ''bowled'', ''00000000-0000-0000-0000-0000000000f1'''), '23514', null, 'no_ball_bowled_rejected');
select throws_ok(pg_temp.ball(23, ', extras_type, extras_runs, dismissal_type, dismissed_player_id, fielder_substitute_name', ', ''wide'', 1, ''caught'', ''00000000-0000-0000-0000-0000000000f1'', ''Sub'''), '23514', null, 'wide_caught_rejected');

select ok((select bool_and(convalidated) from pg_constraint where conrelid = 'public.ball_events'::regclass and contype = 'c'), 'all_ball_check_constraints_validated');

-- ── RLS / grants ──
select tests.authenticate_as_anon();
select cmp_ok((select count(*) from public.ball_events), '>', 0::bigint, 'anon_reads_ball_events');
select cmp_ok((select count(*) from public.matches), '=', 2::bigint, 'anon_reads_matches');
select cmp_ok((select count(*) from public.innings), '=', 2::bigint, 'anon_reads_innings');
select throws_ok($q$select * from public.match_players$q$, '42501', null, 'anon_cannot_select_match_players');
select is((select display_name from public.public_match_players where id = '00000000-0000-0000-0000-0000000000f4'), 'Sam S.', 'anon_sees_junior_first_name_initial');
select is((select display_name from public.public_match_players where id = '00000000-0000-0000-0000-0000000000f3'), 'Bowler', 'opposition_name_passes_through');
select tests.clear_authentication();
update public.club_settings set junior_display = 'hidden';
select tests.authenticate_as_anon();
select is((select display_name from public.public_match_players where id = '00000000-0000-0000-0000-0000000000f4'), 'Junior player', 'hidden_junior_named_junior_player');
select is((select player_id from public.public_match_players where id = '00000000-0000-0000-0000-0000000000f4'), null::uuid, 'hidden_junior_player_id_null');
select throws_ok($q$delete from public.ball_events$q$, '42501', null, 'anon_cannot_delete_ball_events');
select tests.clear_authentication();

select tests.authenticate_as_persona('scorer');
select throws_ok(pg_temp.ball(100), '42501', null, 'scorer_cannot_insert_ball_directly');
select throws_ok($q$update public.innings set status = 'completed'$q$, '42501', null, 'scorer_cannot_update_innings');
select throws_ok($q$insert into public.match_players (match_id, side, display_name) values ('00000000-0000-0000-0000-000000000001', 'home', 'X')$q$, '42501', null, 'scorer_cannot_insert_match_players');
select throws_ok($q$insert into public.matches (season_id, competition_id, opponent_id, match_date)
  values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000c1', now())$q$, '42501', null, 'scorer_cannot_create_fixture');
select tests.clear_authentication();

select tests.authenticate_as_persona('coach');
select lives_ok($q$insert into public.matches (id, season_id, competition_id, opponent_id, match_date)
  values ('00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000c1', now() + interval '7 days')$q$, 'coach_creates_upcoming_fixture');
select is((select created_by from public.matches where id = '00000000-0000-0000-0000-000000000003'), tests.user_id('coach'), 'created_by_stamped');
select throws_ok($q$insert into public.matches (season_id, competition_id, opponent_id, match_date, status)
  values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000c1', now(), 'completed')$q$, '42501', null, 'coach_cannot_insert_non_upcoming_status');
select lives_ok($q$update public.matches set ground_id = '00000000-0000-0000-0000-0000000000d1' where id = '00000000-0000-0000-0000-000000000001'$q$, 'coach_edits_upcoming_fixture');
select is((select ground_id from public.matches where id = '00000000-0000-0000-0000-000000000001'), '00000000-0000-0000-0000-0000000000d1'::uuid, 'coach_edit_persisted');
select is(pg_temp.rows_affected('update public.matches set ground_id = null where id = ''00000000-0000-0000-0000-000000000002'''), 0::bigint, 'coach_cannot_edit_completed_match');
select throws_ok($q$update public.matches set status = 'completed' where id = '00000000-0000-0000-0000-000000000001'$q$, '42501', null, 'coach_cannot_update_status_column');
select throws_ok($q$update public.matches set result_text = 'won' where id = '00000000-0000-0000-0000-000000000001'$q$, '42501', null, 'coach_cannot_update_result_columns');
select is(pg_temp.rows_affected('delete from public.matches where id = ''00000000-0000-0000-0000-000000000003'''), 0::bigint, 'coach_cannot_delete_match');
select tests.clear_authentication();

select tests.authenticate_as_persona('admin');
select is(pg_temp.rows_affected('delete from public.matches where id = ''00000000-0000-0000-0000-000000000002'''), 0::bigint, 'admin_cannot_delete_completed_match');
select is(pg_temp.rows_affected('delete from public.matches where id = ''00000000-0000-0000-0000-000000000003'''), 1::bigint, 'admin_deletes_upcoming_match');
select tests.clear_authentication();

update public.club_entitlements set billing_status = 'suspended';
select tests.authenticate_as_persona('coach');
select is(pg_temp.rows_affected('update public.matches set ground_id = null where id = ''00000000-0000-0000-0000-000000000001'''), 0::bigint, 'suspended_club_blocks_fixture_edit');
select tests.clear_authentication();

select * from finish();
rollback;
