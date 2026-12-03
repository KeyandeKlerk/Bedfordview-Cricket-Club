begin;
select plan(61);

select tests.make_persona('coach');
select tests.make_persona('shop');
select tests.make_persona('admin');
select tests.make_persona('player');

create temp table t (k text primary key, v text);
grant select, insert, update on t to anon, authenticated, service_role;
create function pg_temp.tv(k text) returns text language sql stable as $$ select v from t where k = tv.k $$;
grant execute on all functions in schema pg_temp to anon, authenticated, service_role;

-- Each RPC sets app.source transaction-locally; tests share one transaction, so clear it between steps.
create function pg_temp.reset_context() returns void language sql as $$
  select set_config('app.source', '', true), set_config('app.actor_kind', '', true),
         set_config('request.headers', '', true);
$$;
grant execute on function pg_temp.reset_context() to anon, authenticated, service_role;

-- ---------------------------------------------------------------- user attribution
-- insert_logged_with_actor
select pg_temp.reset_context();
select tests.authenticate_as_persona('coach');
insert into public.players (first_name, last_name) values ('Audrey', 'Trail');
select tests.clear_authentication();
insert into t select 'audrey', id::text from public.players where first_name = 'Audrey' and last_name = 'Trail';

select is((select count(*) from audit.log where table_name = 'players' and record_id = pg_temp.tv('audrey')),
  1::bigint, 'insert_logged_with_actor');
select is((select actor_user_id from audit.log where table_name = 'players' and record_id = pg_temp.tv('audrey')),
  tests.user_id('coach'), 'insert_actor_is_coach');
select ok((select actor_roles @> array['coach'] from audit.log where table_name = 'players' and record_id = pg_temp.tv('audrey')),
  'insert_actor_roles_include_coach');
select is((select actor_kind from audit.log where table_name = 'players' and record_id = pg_temp.tv('audrey')),
  'user', 'insert_actor_kind_user');
select is((select action from audit.log where table_name = 'players' and record_id = pg_temp.tv('audrey')),
  'INSERT', 'insert_action_recorded');
select is((select new_values ->> 'first_name' from audit.log where table_name = 'players' and record_id = pg_temp.tv('audrey')),
  'Audrey', 'insert_new_values_full_row');
select is((select source from audit.log where table_name = 'players' and record_id = pg_temp.tv('audrey')),
  'rest:authenticated', 'direct_write_without_source_names_jwt_role');
select ok((select txid = txid_current() and occurred_at = now() from audit.log
            where table_name = 'players' and record_id = pg_temp.tv('audrey')), 'txid_and_time_recorded');

-- composite_primary_key_record_id (user_roles has no id column)
select is((select record_id from audit.log where table_name = 'user_roles' and action = 'INSERT'
            and new_values ->> 'user_id' = tests.user_id('coach')::text),
  tests.user_id('coach')::text || ':coach', 'composite_primary_key_record_id');

-- ---------------------------------------------------------------- RPC attribution
insert into public.products (name, category, price_cents) values ('Audit cap', 'kit', 5000);
select tests.set_client_ip('10.9.9.9');
select tests.authenticate_as_anon();
insert into t select 'order', (public.create_order(
  jsonb_build_array(jsonb_build_object('product_id', (select id from public.products where name = 'Audit cap'), 'qty', 1)),
  '{"name":"Gwen Guest","email":"gwen@example.com"}'::jsonb) ->> 'order_id');
select tests.clear_authentication();

select is((select actor_kind || '|' || source from audit.log where table_name = 'orders' and record_id = pg_temp.tv('order')
            and action = 'INSERT'),
  'anon|rpc:create_order', 'anon_rpc_insert_attributed');

-- rpc_source_recorded
select pg_temp.reset_context();
select tests.authenticate_as_persona('shop');
select public.mark_order_paid(pg_temp.tv('order')::uuid, 'EFT-123');
select tests.clear_authentication();
select is((select source from audit.log where table_name = 'orders' and record_id = pg_temp.tv('order') and action = 'UPDATE'
            and new_values ->> 'status' = 'paid'),
  'rpc:mark_order_paid', 'rpc_source_recorded');
select is((select actor_user_id from audit.log where table_name = 'orders' and record_id = pg_temp.tv('order') and action = 'UPDATE'
            and new_values ->> 'status' = 'paid'),
  tests.user_id('shop'), 'rpc_actor_recorded');

-- request_id_recorded
select pg_temp.reset_context();
select set_config('request.headers', '{"x-request-id":"req-abc-123"}', true);
update public.players set jersey_number = 41 where id = pg_temp.tv('audrey')::uuid;
select is((select request_id from audit.log where table_name = 'players' and record_id = pg_temp.tv('audrey')
            and new_values ->> 'jersey_number' = '41'),
  'req-abc-123', 'request_id_recorded');
select set_config('request.headers', jsonb_build_object('x-request-id', repeat('r', 500))::text, true);
update public.players set jersey_number = 42 where id = pg_temp.tv('audrey')::uuid;
select is((select length(request_id) from audit.log where table_name = 'players' and record_id = pg_temp.tv('audrey')
            and new_values ->> 'jersey_number' = '42'),
  128, 'request_id_capped_at_128');
select pg_temp.reset_context();

-- ---------------------------------------------------------------- UPDATE diffs
-- update_stores_changed_fields_only
update public.players set jersey_number = 7, batting_style = 'right' where id = pg_temp.tv('audrey')::uuid;
select is((select changed_fields from audit.log where table_name = 'players' and record_id = pg_temp.tv('audrey')
            and new_values ->> 'jersey_number' = '7'),
  array['batting_style', 'jersey_number'], 'update_stores_changed_fields_only');
select is((select old_values from audit.log where table_name = 'players' and record_id = pg_temp.tv('audrey')
            and new_values ->> 'jersey_number' = '7'),
  '{"jersey_number": 42, "batting_style": null}'::jsonb, 'update_old_values_changed_keys_only');
select is((select new_values from audit.log where table_name = 'players' and record_id = pg_temp.tv('audrey')
            and new_values ->> 'jersey_number' = '7'),
  '{"jersey_number": 7, "batting_style": "right"}'::jsonb, 'update_new_values_changed_keys_only');

-- noop_update_not_logged
insert into t select 'n_before', count(*)::text from audit.log where table_name = 'players' and record_id = pg_temp.tv('audrey');
update public.players set jersey_number = jersey_number where id = pg_temp.tv('audrey')::uuid;
select is((select count(*) from audit.log where table_name = 'players' and record_id = pg_temp.tv('audrey')),
  pg_temp.tv('n_before')::bigint, 'noop_update_not_logged');

-- updated_at_only_update_not_logged
update public.players set updated_at = now() - interval '1 day' where id = pg_temp.tv('audrey')::uuid;
select is((select count(*) from audit.log where table_name = 'players' and record_id = pg_temp.tv('audrey')),
  pg_temp.tv('n_before')::bigint, 'updated_at_only_update_not_logged');

-- delete_logged_with_old_values
insert into public.grounds (name) values ('Audit Oval');
insert into t select 'ground', id::text from public.grounds where name = 'Audit Oval';
delete from public.grounds where name = 'Audit Oval';
select is((select old_values ->> 'name' from audit.log where table_name = 'grounds' and record_id = pg_temp.tv('ground')
            and action = 'DELETE'),
  'Audit Oval', 'delete_logged_with_old_values');

-- ---------------------------------------------------------------- service role / system / operator (Review Focus 5)
-- service_role_without_context_is_system_unknown
select pg_temp.reset_context();
select tests.authenticate_as_service_role();
insert into public.grounds (name) values ('Service Ground');
select tests.clear_authentication();
select is((select actor_kind || '|' || source || '|' || coalesce(actor_user_id::text, 'null') from audit.log
            where table_name = 'grounds' and new_values ->> 'name' = 'Service Ground'),
  'system|rest:service_role|null', 'service_role_without_context_is_system_rest');

-- operator_context_recorded
select tests.authenticate_as_service_role();
select set_config('app.actor_kind', 'operator', true), set_config('app.source', 'script:provision', true);
insert into public.grounds (name) values ('Operator Ground');
select tests.clear_authentication();
select is((select actor_kind || '|' || source from audit.log where table_name = 'grounds' and new_values ->> 'name' = 'Operator Ground'),
  'operator|script:provision', 'operator_context_recorded');
select pg_temp.reset_context();

-- authenticated_user_cannot_claim_operator
select tests.authenticate_as_persona('coach');
select set_config('app.actor_kind', 'operator', true);
insert into public.players (first_name, last_name) values ('Op', 'Claimer');
select tests.clear_authentication();
select is((select actor_kind from audit.log where table_name = 'players' and new_values ->> 'first_name' = 'Op'),
  'user', 'authenticated_user_cannot_claim_operator');
select pg_temp.reset_context();

-- cron_job_source_recorded (cron body convention: set_config then the job function)
select set_config('app.source', 'cron:membership_expiry', true);
insert into public.grounds (name) values ('Cron Ground');
select is((select actor_kind || '|' || source from audit.log where table_name = 'grounds' and new_values ->> 'name' = 'Cron Ground'),
  'system|cron:membership_expiry', 'cron_job_source_recorded');
select pg_temp.reset_context();

-- private_scoring_sessions_audited (row-level capture on a private table)
insert into private.scoring_sessions (match_id, holder_user_id, session_id)
  select tests.seed_upcoming_match(), tests.user_id('coach'), gen_random_uuid();
select is((select count(*) from audit.log where table_name = 'private.scoring_sessions' and action = 'INSERT'),
  1::bigint, 'private_scoring_sessions_logged');
-- heartbeat_only_update_not_logged (lock heartbeats every 30s are not audit events)
update private.scoring_sessions set heartbeat_at = now() + interval '30 seconds';
select is((select count(*) from audit.log where table_name = 'private.scoring_sessions'),
  1::bigint, 'heartbeat_only_update_not_logged');

-- truncate_logged
create table public.zz_audit_probe (id uuid primary key default gen_random_uuid(), label text not null);
select ok(exists (select 1 from pg_trigger where tgrelid = 'public.zz_audit_probe'::regclass and tgname = 'audit_capture'),
  'new_table_auto_audited');
select ok(exists (select 1 from pg_trigger where tgrelid = 'public.zz_audit_probe'::regclass and tgname = 'audit_capture_truncate'),
  'new_table_auto_truncate_audited');
insert into public.zz_audit_probe (label) values ('one');
select is((select count(*) from audit.log where table_name = 'zz_audit_probe' and action = 'INSERT'), 1::bigint,
  'new_table_insert_logged');
truncate public.zz_audit_probe;
select is((select count(*) from audit.log where table_name = 'zz_audit_probe' and action = 'TRUNCATE' and record_id = '*'),
  1::bigint, 'truncate_logged');

-- ---------------------------------------------------------------- tamper-proofing
select tests.authenticate_as_persona('admin');
select throws_ok($$delete from audit.log$$, '42501', null, 'admin_cannot_delete_audit');
select throws_ok($$update audit.log set source = 'x'$$, '42501', null, 'admin_cannot_update_audit');
select tests.clear_authentication();
select tests.authenticate_as_service_role();
select throws_ok($$update audit.log set source = 'x'$$, '42501', null, 'service_role_cannot_update_audit');
select throws_ok($$delete from audit.log$$, '42501', null, 'service_role_cannot_delete_audit');
select throws_ok($$truncate audit.log$$, '42501', null, 'service_role_cannot_truncate_audit');
select tests.clear_authentication();
-- Even the owner is stopped by the trigger without the maintenance flag.
select throws_ok($$update audit.log set source = 'x'$$, 'P0001', 'AUDIT_IMMUTABLE', 'owner_update_blocked_without_maintenance_flag');
select throws_ok($$delete from audit.log$$, 'P0001', 'AUDIT_IMMUTABLE', 'owner_delete_blocked_without_maintenance_flag');
select throws_ok($$truncate audit.log$$, 'P0001', 'AUDIT_IMMUTABLE', 'owner_truncate_blocked_without_maintenance_flag');

-- ---------------------------------------------------------------- read path
select tests.authenticate_as_persona('coach');
select is((select count(*) from public.audit_events), 0::bigint, 'non_admin_reads_no_audit_events');
select tests.clear_authentication();
select tests.authenticate_as_anon();
select throws_ok($$select * from public.audit_events$$, '42501', null, 'anon_cannot_read_audit_events');
select tests.clear_authentication();
select tests.authenticate_as_persona('admin');
select is((select count(*) from public.audit_events where table_name = 'players' and record_id = pg_temp.tv('audrey')),
  4::bigint, 'admin_reads_audit_events');
select tests.clear_authentication();

-- ---------------------------------------------------------------- retention
insert into audit.log (occurred_at, actor_kind, source, table_name, record_id, action)
values (now() - interval '3 years', 'system', 'test', 'matches', 'old-match', 'INSERT'),
       (now() - interval '3 years', 'system', 'test', 'orders', 'old-order', 'INSERT'),
       (now() - interval '8 years', 'system', 'test', 'orders', 'ancient-order', 'INSERT');
select private.audit_retention();
select is((select array_agg(record_id order by record_id) from audit.log where record_id in ('old-match','old-order','ancient-order')),
  array['old-order'], 'retention_purges_by_category');
select is((select schedule from cron.job where jobname = 'audit-retention'), '0 3 1 * *', 'audit_retention_cron_scheduled');
-- Final review (11): the job tolerates bad values (CHECK dropped in this transaction to simulate legacy data) and
-- never purges commerce rows younger than 7 years.
insert into audit.log (occurred_at, actor_kind, source, table_name, record_id, action)
values (now() - interval '6 years', 'system', 'test', 'orders', 'six-year-order', 'INSERT');
alter table public.club_settings drop constraint club_settings_audit_retention_years_valid;
update public.club_settings set audit_retention_years = '{"commerce":"x","default":-5}';
select private.audit_retention();
update public.club_settings set audit_retention_years = '{"commerce":1,"default":1}';
select private.audit_retention();
select is((select count(*) from audit.log where record_id = 'six-year-order'), 1::bigint,
  'retention_tolerates_bad_values_and_keeps_commerce_floor');

-- ---------------------------------------------------------------- POPIA pseudonymisation
-- Subject = persona 'player' (user + claimed player). Unrelated subject = 'other_player'.
select tests.make_persona('other_player');
select pg_temp.reset_context();
select tests.authenticate_as_persona('player');
select public.update_my_player_private(tests.player_id('player'), '{"email":"pat.old@test.local"}'::jsonb);
select pg_temp.reset_context();
select public.update_my_player_private(tests.player_id('player'), '{"email":"pat.new@test.local","phone":"0820000000"}'::jsonb);
select tests.clear_authentication();
select pg_temp.reset_context();
select tests.authenticate_as_persona('other_player');
select public.update_my_player_private(tests.player_id('other_player'), '{"email":"olive@test.local"}'::jsonb);
select tests.clear_authentication();
select pg_temp.reset_context();
-- Data about the subject in other tables (direct owner writes; audited like any other).
insert into public.player_claims (player_id, user_id, claimant_email)
  values (pg_temp.tv('audrey')::uuid, tests.user_id('player'), 'pat.claim@test.local');
insert into public.player_claim_invites (player_id, invitee_email, invited_by)
  values (tests.player_id('player'), 'pat.invite@test.local', tests.user_id('coach'));
insert into t select 'm', tests.seed_upcoming_match()::text;
insert into public.match_players (match_id, side, player_id) values (pg_temp.tv('m')::uuid, 'home', tests.player_id('player'));
insert into public.enquiries (name, email, message) values ('Pat Player', 'Pat.Enq@test.local', 'Please call me');
insert into public.enquiries (name, email, message) values ('Ann Other', 'ann@test.local', 'Unrelated');
insert into t select 'claim', id::text from public.player_claims where claimant_email = 'pat.claim@test.local';

select is((select old_values ->> 'email' from audit.log where table_name = 'player_private'
            and new_values ->> 'email' = 'pat.new@test.local'),
  'pat.old@test.local', 'pii_present_before_pseudonymise');

select tests.authenticate_as_persona('player');
select throws_ok(format('select audit.pseudonymise_subject(%L, %L)', tests.user_id('player'), tests.player_id('player')),
  '42501', null, 'user_cannot_pseudonymise');
select tests.clear_authentication();

select tests.authenticate_as_service_role();
select cmp_ok(audit.pseudonymise_subject(tests.user_id('player'), tests.player_id('player'), 'pat.enq@test.local'), '>=', 6,
  'pseudonymise_returns_rows_changed');
select tests.clear_authentication();

-- pseudonymise_removes_subject_ids (record_id, values, actor)
select is((select count(*) from audit.log
            where actor_user_id in (tests.user_id('player'), tests.player_id('player'))
               or record_id || coalesce(old_values::text, '') || coalesce(new_values::text, '')
                  ~ (tests.user_id('player')::text || '|' || tests.player_id('player')::text)),
  0::bigint, 'pseudonymise_removes_subject_ids');
select is((select count(*) from audit.log where table_name = 'player_private' and source = 'rpc:update_my_player_private'
            and actor_user_id is distinct from tests.user_id('other_player')
            and (old_values ->> 'email' is not null or new_values ->> 'email' is not null or new_values ->> 'phone' is not null)),
  0::bigint, 'pseudonymise_subject_redacts_pii');
select is((select count(distinct actor_user_id) from audit.log where table_name = 'player_private'
            and source = 'rpc:update_my_player_private' and actor_user_id is distinct from tests.user_id('other_player')),
  1::bigint, 'pseudonym_is_one_value_per_call');
select is((select count(*) from audit.log where table_name = 'player_claims' and record_id = pg_temp.tv('claim')
            and new_values ->> 'claimant_email' is not null), 0::bigint, 'claimant_email_redacted');
select is((select count(*) from audit.log where table_name = 'player_claim_invites'
            and new_values ->> 'invitee_email' is not null), 0::bigint, 'invitee_email_redacted');
select ok((select new_values ? 'invited_by' and new_values ->> 'invited_by' = tests.user_id('coach')::text
             from audit.log where table_name = 'player_claim_invites' and action = 'INSERT'),
  'other_actor_ids_untouched');
select is((select count(*) from audit.log where table_name = 'enquiries' and action = 'INSERT'
            and new_values ->> 'name' is null and new_values ->> 'email' is null and new_values ->> 'message' is null),
  1::bigint, 'enquiry_fields_redacted');
select is((select new_values ->> 'message' from audit.log where table_name = 'enquiries' and new_values ->> 'name' = 'Ann Other'),
  'Unrelated', 'unrelated_enquiry_untouched');
select is((select new_values ->> 'email' from audit.log where table_name = 'player_private' and actor_user_id = tests.user_id('other_player')),
  'olive@test.local', 'unrelated_subject_untouched');
select ok((select count(*) = 1 from audit.log where table_name = 'match_players' and action = 'INSERT'
             and new_values ->> 'match_id' = pg_temp.tv('m')),
  'match_players_row_kept');
-- display_name is NULL on our-side match_players rows (check constraint); the key list is pinned directly:
select is(audit.redact_pii('{"display_name":"A","claimant_email":"a@b.c","invitee_email":"x","customer_phone":"1","emergency_contact_name":"E","note":"keep"}'::jsonb, 'match_players'),
  '{"display_name":null,"claimant_email":null,"invitee_email":null,"customer_phone":null,"emergency_contact_name":null,"note":"keep"}'::jsonb,
  'pii_key_patterns');

-- coach_erasure_keeps_created_players: the coach acted on Audrey's row but is not its data subject.
select tests.authenticate_as_service_role();
select audit.pseudonymise_subject(tests.user_id('coach'), null);
select tests.clear_authentication();
select is((select new_values ->> 'first_name' || ' ' || (new_values ->> 'last_name') from audit.log
            where table_name = 'players' and record_id = pg_temp.tv('audrey') and action = 'INSERT'),
  'Audrey Trail', 'coach_erasure_keeps_created_players');
select is((select count(*) from audit.log where actor_user_id = tests.user_id('coach')
            or coalesce(new_values::text, '') || coalesce(old_values::text, '') || record_id like '%' || tests.user_id('coach')::text || '%'),
  0::bigint, 'coach_ids_removed');

-- two_calls_use_different_pseudonyms (no stored mapping): the subject acts again, then is erased again.
select tests.authenticate_as_persona('player');
select public.update_my_player_private(tests.player_id('player'), '{"phone":"0831111111"}'::jsonb);
select tests.clear_authentication();
select pg_temp.reset_context();
select tests.authenticate_as_service_role();
select audit.pseudonymise_subject(tests.user_id('player'), tests.player_id('player'));
select tests.clear_authentication();
select is((select count(distinct actor_user_id) from audit.log where table_name = 'player_private'
            and source = 'rpc:update_my_player_private' and actor_user_id is distinct from tests.user_id('other_player')),
  2::bigint, 'two_calls_use_different_pseudonyms');

select * from finish();
rollback;
