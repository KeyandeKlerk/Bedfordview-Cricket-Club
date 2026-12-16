begin;
select plan(62);

-- Membership rule (§7.13) tests are at the end of this file (membership_required_when_flag_on, override_with_reason_succeeds).

select tests.make_persona('player');
select tests.make_persona('other_player');
select tests.make_persona('guardian');
select tests.make_persona('coach');
select tests.make_persona('scorer');

create temp table notif_log (user_id uuid, type text, idempotency_key text);
create or replace function private.notify(user_id uuid, type text, title text, body text, data jsonb, idempotency_key text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into pg_temp.notif_log values (notify.user_id, notify.type, notify.idempotency_key);
end $$;

create temp table t (k text primary key, v uuid);
grant select, insert on t to anon, authenticated;
insert into t values ('m', tests.seed_upcoming_match(11)), ('jm', tests.seed_upcoming_match(11));
with tm as (insert into public.teams (name, category) values ('Junior side', 'junior') returning id)
update public.matches set team_id = (select id from tm) where id = (select v from t where k = 'jm');
create function pg_temp.m() returns uuid language sql stable as $$ select v from t where k = 'm' $$;
create function pg_temp.jm() returns uuid language sql stable as $$ select v from t where k = 'jm' $$;
create function pg_temp.sel(mid uuid, pid uuid) returns text language sql stable as $$
  select status from public.selections where match_id = mid and player_id = pid $$;

grant execute on all functions in schema pg_temp to anon, authenticated;
grant select, insert on notif_log to authenticated;

-- player_cannot_save
select tests.authenticate_as_persona('player');
select tests.expect_error($$select public.save_selection(pg_temp.m(), '[]'::jsonb)$$, 'FORBIDDEN');
select tests.expect_error($$select public.announce_selection(pg_temp.m())$$, 'FORBIDDEN');
select throws_ok($$insert into public.selections (match_id, player_id) values (pg_temp.m(), tests.player_id('player'))$$,
  '42501', null, 'player_cannot_insert_directly');

-- coach_saves_selection
select tests.authenticate_as_persona('coach');
select is(public.save_selection(pg_temp.m(), jsonb_build_array(
    jsonb_build_object('player_id', tests.player_id('player'), 'position', 1),
    jsonb_build_object('player_id', tests.squad_player(pg_temp.m(), 1), 'position', 2, 'role', 'reserve', 'override_reason', 'short of players'),
    jsonb_build_object('player_id', tests.squad_player(pg_temp.m(), 2), 'position', 3))),
  3, 'coach_saves_selection');
select is((select count(*) from public.selections where match_id = pg_temp.m()), 3::bigint, 'three_rows_saved');
select is((select selected_by from public.selections where match_id = pg_temp.m() and player_id = tests.player_id('player')),
  tests.user_id('coach'), 'selected_by_is_caller');
select is((select role || '/' || override_reason from public.selections where match_id = pg_temp.m() and player_id = tests.squad_player(pg_temp.m(), 1)),
  'reserve/short of players', 'role_and_override_reason_stored');

-- eligibility
select tests.expect_error(format($$select public.save_selection(pg_temp.m(), '[{"player_id":"%s"}]')$$, tests.player_id('junior')), 'INVALID_INPUT');
select tests.expect_error(format($$select public.save_selection(pg_temp.jm(), '[{"player_id":"%s"}]')$$, tests.player_id('player')), 'INVALID_INPUT');
select lives_ok(format($$select public.save_selection(pg_temp.jm(), '[{"player_id":"%s","position":1}]')$$, tests.player_id('junior')),
  'junior_eligible_for_junior_competition');
select tests.expect_error(format($$select public.save_selection(pg_temp.m(), '[{"player_id":"%s"},{"player_id":"%s"}]')$$,
  tests.player_id('player'), tests.player_id('player')), 'INVALID_INPUT');
select tests.expect_error($$select public.save_selection(pg_temp.m(), '[{"player_id":"00000000-0000-0000-0000-00000000dead"}]')$$, 'INVALID_INPUT');
select tests.clear_authentication();
update public.players set archived_at = now() where id = tests.squad_player(pg_temp.m(), 3);
select tests.authenticate_as_persona('coach');
select tests.expect_error(format($$select public.save_selection(pg_temp.m(), '[{"player_id":"%s"}]')$$, tests.squad_player(pg_temp.m(), 3)), 'INVALID_INPUT');

-- never-announced rows that are un-picked are removed
select public.save_selection(pg_temp.m(), jsonb_build_array(
    jsonb_build_object('player_id', tests.player_id('player'), 'position', 1),
    jsonb_build_object('player_id', tests.squad_player(pg_temp.m(), 1), 'position', 2),
    jsonb_build_object('player_id', tests.squad_player(pg_temp.m(), 4), 'position', 3)));
select is((select count(*) from public.selections where match_id = pg_temp.m() and player_id = tests.squad_player(pg_temp.m(), 2)),
  0::bigint, 'unannounced_unpicked_row_removed');

-- players do not see unannounced selections; anon neither
select tests.authenticate_as_persona('player');
select is((select count(*) from public.selections), 0::bigint, 'player_cannot_see_unannounced');
select tests.authenticate_as_persona('scorer');
select is((select count(*) from public.selections where match_id = pg_temp.m()), 3::bigint, 'scorer_reads_selections');

-- announce_is_idempotent
select tests.authenticate_as_persona('coach');
select is(public.announce_selection(pg_temp.m()), 3, 'announce_first_call');
select tests.clear_authentication();
select is((select count(*) from notif_log where type = 'selection_announced' and user_id = tests.user_id('player')), 1::bigint, 'announce_notifies_selected_player');
create temp table n1 as select count(*) c from notif_log;
select tests.authenticate_as_persona('coach');
select is(public.announce_selection(pg_temp.m()), 0, 'announce_second_call_is_noop');
select tests.clear_authentication();
select is((select count(*) from notif_log), (select c from n1), 'announce_is_idempotent');

select tests.authenticate_as_persona('player');
select is((select count(*) from public.selections), 1::bigint, 'player_reads_own_announced_selection');
select tests.clear_authentication();
-- anon_sees_announced_selections_only
select public.save_selection(pg_temp.m(), jsonb_build_array(
    jsonb_build_object('player_id', tests.player_id('player'), 'position', 1),
    jsonb_build_object('player_id', tests.squad_player(pg_temp.m(), 1), 'position', 2),
    jsonb_build_object('player_id', tests.squad_player(pg_temp.m(), 4), 'position', 3),
    jsonb_build_object('player_id', tests.squad_player(pg_temp.m(), 5), 'position', 4)))
  from (select tests.authenticate_as_persona('coach')) x;
select tests.authenticate_as_anon();
select is((select count(*) from public.public_selections where match_id = pg_temp.m()), 3::bigint, 'anon_sees_announced_selections_only');
select is((select string_agg(attname, ',' order by attnum) from pg_attribute
            where attrelid = 'public.public_selections'::regclass and attnum > 0), 'match_id,player_id,status,position,role', 'anon_view_columns');
select throws_ok($$select * from public.selections$$, '42501', null, 'anon_has_no_direct_table_access');
select tests.clear_authentication();
update public.club_settings set junior_display = 'hidden';
update public.selections set announced_at = now() where match_id = pg_temp.jm();
select tests.authenticate_as_anon();
select is((select count(*) from public.public_selections where match_id = pg_temp.jm()), 0::bigint, 'hidden_junior_not_shown_to_anon');
select tests.clear_authentication();
update public.club_settings set junior_display = 'first_name_initial';

-- confirm / withdraw
select tests.authenticate_as_persona('other_player');
select tests.expect_error($$select public.confirm_selection(pg_temp.m(), tests.player_id('player'))$$, 'FORBIDDEN');
select tests.authenticate_as_persona('player');
select lives_ok($$select public.confirm_selection(pg_temp.m(), tests.player_id('player'))$$, 'player_confirms');
select is(pg_temp.sel(pg_temp.m(), tests.player_id('player')), 'confirmed', 'status_confirmed');
select tests.expect_error($$select public.confirm_selection(pg_temp.m(), tests.player_id('player'))$$, 'INVALID_TRANSITION');
select lives_ok($$select public.withdraw_selection(pg_temp.m(), tests.player_id('player'), 'injured')$$, 'confirmed_player_withdraws');
select is(pg_temp.sel(pg_temp.m(), tests.player_id('player')), 'withdrawn', 'status_withdrawn');
select is((select withdrawal_kind || '/' || withdrawn_by::text from public.selections
            where match_id = pg_temp.m() and player_id = tests.player_id('player')),
  'player/' || tests.user_id('player')::text, 'player_withdrawal_kind_recorded');
select tests.expect_error($$select public.confirm_selection(pg_temp.m(), tests.player_id('player'))$$, 'INVALID_TRANSITION');
select tests.expect_error($$select public.withdraw_selection(pg_temp.m(), tests.player_id('player'), null)$$, 'INVALID_TRANSITION');
select tests.expect_error($$select public.save_selection(pg_temp.m(), '[]')$$, 'FORBIDDEN');
select throws_ok($$update public.selections set status = 'selected' where player_id = tests.player_id('player')$$,
  '42501', null, 'player_cannot_reselect_directly');
select tests.expect_error($$select public.confirm_selection(pg_temp.jm(), tests.player_id('player'))$$, 'NOT_FOUND');

-- Final review (10): a response locks the match row FOR SHARE before checking its status, so it serialises
-- against start_match (FOR UPDATE) and cannot land after the match has started.
select ok((select prosrc from pg_proc where oid = 'private.respond_selection(text, uuid, uuid, text)'::regprocedure)
            ~ 'from public\.matches x where x\.id = respond_selection\.match_id for share',
  'respond_selection_locks_match_for_share');

-- guardian confirms for the unclaimed junior
select tests.authenticate_as_persona('guardian');
select lives_ok($$select public.confirm_selection(pg_temp.jm(), tests.player_id('junior'))$$, 'guardian_confirms_for_dependant');

-- coach can re-pick a withdrawn player (back to selected, unannounced)
select tests.authenticate_as_persona('coach');
select public.save_selection(pg_temp.m(), jsonb_build_array(jsonb_build_object('player_id', tests.player_id('player'), 'position', 1)));
select is(pg_temp.sel(pg_temp.m(), tests.player_id('player')), 'selected', 'coach_can_repick_withdrawn_player');
select is((select count(*) from public.selections where match_id = pg_temp.m() and status = 'withdrawn'), 2::bigint,
  'announced_players_dropped_by_coach_marked_withdrawn');
select is((select count(*) from public.selections where match_id = pg_temp.m() and withdrawal_kind = 'coach'
            and withdrawn_by = tests.user_id('coach')), 2::bigint, 'coach_removal_recorded_as_coach_kind');
select is((select count(*) from public.selections where match_id = pg_temp.m() and player_id = tests.player_id('player') and withdrawal_kind is not null),
  0::bigint, 'repick_clears_withdrawal_kind');

-- Final review (Important 4): announcement keys are versioned, so a withdrawn player re-picked and re-announced
-- is told again; a coach removing an announced player tells the player (and guardians).
select is(public.announce_selection(pg_temp.m()), 1, 'reannounce_repicked_player');
select tests.clear_authentication();
select is((select count(*) from notif_log where type = 'selection_announced' and user_id = tests.user_id('player')),
  2::bigint, 'reannounce_notifies_repicked_player_again');
select tests.authenticate_as_persona('coach');
select public.save_selection(pg_temp.jm(), '[]');
select tests.clear_authentication();
select is((select count(*) from notif_log where type = 'selection_removed' and user_id = tests.user_id('guardian')
            and idempotency_key like 'selection_removed:' || pg_temp.jm() || ':' || tests.player_id('junior') || ':%'),
  1::bigint, 'removal_of_announced_player_notifies_guardian');
create temp table n2 as select count(*) c from notif_log where type = 'selection_removed';
select tests.authenticate_as_persona('coach');
select public.save_selection(pg_temp.jm(), '[]');
select tests.clear_authentication();
select is((select count(*) from notif_log where type = 'selection_removed'), (select c from n2), 'removal_notifies_once');
select is((select status from public.selections where match_id = pg_temp.jm() and player_id = tests.player_id('junior')),
  'withdrawn', 'removed_junior_marked_withdrawn');
select tests.authenticate_as_persona('coach');

-- suspended club: every selection RPC is refused
select tests.clear_authentication();
update public.club_entitlements set billing_status = 'suspended';
select tests.authenticate_as_persona('coach');
select tests.expect_error($$select public.save_selection(pg_temp.m(), '[]')$$, 'CLUB_SUSPENDED');
select tests.expect_error($$select public.announce_selection(pg_temp.m())$$, 'CLUB_SUSPENDED');
select tests.authenticate_as_persona('guardian');
select tests.expect_error($$select public.confirm_selection(pg_temp.jm(), tests.player_id('junior'))$$, 'CLUB_SUSPENDED');
select tests.expect_error($$select public.withdraw_selection(pg_temp.jm(), tests.player_id('junior'), null)$$, 'CLUB_SUSPENDED');
select tests.clear_authentication();
update public.club_entitlements set billing_status = 'active';

-- completion_marks_did_not_play / confirm_after_match_start
select tests.clear_authentication();
select public.save_selection(pg_temp.m(), jsonb_build_array(jsonb_build_object('player_id', tests.player_id('player'), 'position', 1),
    jsonb_build_object('player_id', tests.squad_player(pg_temp.m(), 1), 'position', 2)))
  from (select tests.authenticate_as_persona('coach')) x;
select public.announce_selection(pg_temp.m());
select tests.clear_authentication();
update public.selections set status = 'confirmed' where match_id = pg_temp.m() and player_id = tests.squad_player(pg_temp.m(), 1);
update public.matches set status = 'in_progress' where id = pg_temp.m();
select tests.authenticate_as_persona('player');
select tests.expect_error($$select public.confirm_selection(pg_temp.m(), tests.player_id('player'))$$, 'MATCH_STARTED');
select tests.expect_error($$select public.withdraw_selection(pg_temp.m(), tests.player_id('player'), null)$$, 'MATCH_STARTED');
select tests.authenticate_as_persona('coach');
select tests.expect_error($$select public.save_selection(pg_temp.m(), '[]')$$, 'MATCH_STARTED');
select tests.clear_authentication();
insert into public.match_players (match_id, side, player_id, batting_order)
  values (pg_temp.m(), 'home', tests.squad_player(pg_temp.m(), 1), 1);
update public.matches set status = 'completed' where id = pg_temp.m();
select private.on_match_completed(pg_temp.m());
select is(pg_temp.sel(pg_temp.m(), tests.player_id('player')), 'did_not_play', 'completion_marks_did_not_play');
select is(pg_temp.sel(pg_temp.m(), tests.squad_player(pg_temp.m(), 1)), 'confirmed', 'completion_keeps_players_who_played');

-- player_reliability: coach removals excluded, unconfirmed did_not_play neutral, confirmed did_not_play counted.
-- Player sq5 over five matches in the season: m1 coach-removed, m2 player-withdrew, m3 dnp confirmed,
-- m4 dnp unconfirmed, m5 played (confirmed). Counted: m2, m3, m5 -> selected 3, withdrawn 1, dnp 1, rate 33.3.
insert into public.availability_windows (id, season_id, title, starts_on, ends_on, deadline)
  select '00000000-0000-0000-0000-0000000b0001', season_id, 'Rel', current_date, current_date, now() + interval '1 day'
    from public.matches where id = pg_temp.m();
insert into public.player_availability (window_id, player_id, status)
  values ('00000000-0000-0000-0000-0000000b0001', tests.squad_player(pg_temp.m(), 5), 'available');
do $$
declare mid uuid;
begin
  for n in 1 .. 5 loop
    insert into public.matches (season_id, competition_id, opponent_id, match_date)
      select season_id, competition_id, opponent_id, match_date + n * interval '1 day'
        from public.matches where id = pg_temp.m()
      returning id into mid;
    insert into t values ('r' || n, mid);
  end loop;
end $$;
insert into public.selections (match_id, player_id, status, announced_at, confirmed_at, withdrawal_kind)
  select v, tests.squad_player(pg_temp.m(), 5),
         case k when 'r1' then 'withdrawn' when 'r2' then 'withdrawn' when 'r3' then 'did_not_play' when 'r4' then 'did_not_play' else 'confirmed' end,
         now(),
         case when k in ('r3','r5') then now() end,
         case k when 'r1' then 'coach' when 'r2' then 'player' end
    from t where k like 'r_';
select tests.authenticate_as_persona('coach');
select is((select times_selected || '/' || times_withdrawn || '/' || times_did_not_play || '/' || commitment_rate
             from public.player_reliability where player_id = tests.squad_player(pg_temp.m(), 5)),
  '3/1/1/33.3', 'reliability_excludes_coach_removals_and_unconfirmed_dnp');
select tests.clear_authentication();

-- Membership rule (§7.13): off by default; when on, a pick needs an active membership or an override reason.
select tests.clear_authentication();
insert into t values ('mm', tests.seed_upcoming_match(11));
create function pg_temp.mm() returns uuid language sql stable as $$ select v from t where k = 'mm' $$;
grant execute on function pg_temp.mm() to authenticated;
select tests.authenticate_as_persona('coach');
select lives_ok(format($$select public.save_selection(pg_temp.mm(), '[{"player_id":"%s"}]')$$, tests.squad_player(pg_temp.mm(), 1)),
  'membership_not_required_when_flag_off');
select tests.clear_authentication();
update public.club_settings set require_membership_for_selection = true;
select tests.authenticate_as_persona('coach');
select tests.expect_error(format($$select public.save_selection(pg_temp.mm(), '[{"player_id":"%s"}]')$$, tests.squad_player(pg_temp.mm(), 1)),
  'MEMBERSHIP_REQUIRED');  -- membership_required_when_flag_on
select lives_ok(format($$select public.save_selection(pg_temp.mm(), '[{"player_id":"%s","override_reason":"trial player"}]')$$, tests.squad_player(pg_temp.mm(), 1)),
  'override_with_reason_succeeds');
select tests.clear_authentication();
insert into public.memberships (player_id, tier, status, valid_from, valid_until)
  values (tests.squad_player(pg_temp.mm(), 2), 'senior', 'active', now() - interval '1 day', now() + interval '1 year');
select tests.authenticate_as_persona('coach');
select lives_ok(format($$select public.save_selection(pg_temp.mm(), '[{"player_id":"%s"}]')$$, tests.squad_player(pg_temp.mm(), 2)),
  'active_membership_satisfies_requirement');
select tests.clear_authentication();
update public.club_settings set require_membership_for_selection = false;

select * from finish();
rollback;
