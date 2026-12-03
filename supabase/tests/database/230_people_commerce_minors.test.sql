-- Deferred minors part 1 (20261204000500): club/billing, capabilities negatives, people/claims, commerce, content,
-- audit attribution, availability reliability, and parsing meta-tests.
begin;
select plan(52);

select tests.make_persona('player');
select tests.make_persona('other_player');
select tests.make_persona('guardian');
select tests.make_persona('coach');
select tests.make_persona('scorer');
select tests.make_persona('shop');
select tests.make_persona('admin');
select tests.make_persona('admin_without_mfa');

create function pg_temp.rows_changed(sql text) returns bigint language plpgsql as $$
declare n bigint; begin execute sql; get diagnostics n = row_count; return n; end $$;
grant execute on all functions in schema pg_temp to anon, authenticated;
create temp table t (k text primary key, v text);
grant select, insert, update on t to anon, authenticated;

-- ══ feature_enabled fails closed ═══════════════════════════════════════════════════════════════════
update public.club_entitlements set features = '{"shop":"maybe","analytics":"true","juniors":true,"professional_scoring":null}';
select is(private.feature_enabled('shop'), false, 'feature_enabled_malformed_string_is_false');
select is(private.feature_enabled('analytics'), false, 'feature_enabled_string_true_is_false');
select is(private.feature_enabled('juniors'), true, 'feature_enabled_json_true_is_true');
select is(private.feature_enabled('professional_scoring'), false, 'feature_enabled_null_is_false');
select is(private.feature_enabled('nonexistent'), false, 'feature_enabled_missing_is_false');
update public.club_entitlements set features = '{"professional_scoring":true,"analytics":true,"shop":true,"juniors":true}';

-- ══ Capabilities: negative cases ═══════════════════════════════════════════════════════════════════
select tests.authenticate_as_persona('admin');
select tests.expect_error($$select public.grant_role(gen_random_uuid(), 'coach')$$, 'NOT_FOUND');
select tests.authenticate_as_persona('coach');
select tests.expect_error(format($$select public.revoke_role(%L, 'scorer')$$, tests.user_id('scorer')), 'FORBIDDEN');
select is(pg_temp.rows_changed($$update public.club_settings set name = 'Hacked'$$), 0::bigint, 'club_settings_update_by_non_admin_changes_nothing');
select tests.clear_authentication();
update public.club_settings set require_admin_mfa = true;
select tests.authenticate_as_persona('admin_without_mfa');
select tests.expect_error(format($$select public.grant_role(%L, 'coach')$$, tests.user_id('player')), 'FORBIDDEN');
select is(pg_temp.rows_changed($$update public.club_settings set name = 'Hacked'$$), 0::bigint, 'club_settings_update_by_aal1_admin_changes_nothing');
select tests.clear_authentication();
update public.club_settings set require_admin_mfa = false;
-- Last admin: behavioural (both removal paths), not a source-text check.
delete from public.user_roles where role = 'admin' and user_id <> tests.user_id('admin');
select throws_ok(format($$delete from public.user_roles where user_id = %L and role = 'admin'$$, tests.user_id('admin')), 'P0001', 'LAST_ADMIN', 'last_admin_delete_blocked');
select throws_ok(format($$update public.user_roles set role = 'coach' where user_id = %L and role = 'admin'$$, tests.user_id('admin')), 'P0001', 'LAST_ADMIN', 'last_admin_demote_blocked');
select tests.authenticate_as_persona('admin');
select tests.expect_error(format($$select public.revoke_role(%L, 'admin')$$, tests.user_id('admin')), 'LAST_ADMIN');
select tests.clear_authentication();
-- Reference-data writes while suspended
insert into public.seasons (name, start_date, end_date) values ('Existing','2029-01-01','2029-12-31');
update public.club_entitlements set billing_status = 'suspended';
select tests.authenticate_as_persona('admin');
select throws_ok($$insert into public.seasons (name, start_date, end_date) values ('S','2030-01-01','2030-12-31')$$, '42501', null, 'suspended_blocks_seasons_insert');
select throws_ok($$insert into public.grounds (name) values ('G')$$, '42501', null, 'suspended_blocks_grounds_insert');
select throws_ok($$insert into public.opponents (canonical_name) values ('O')$$, '42501', null, 'suspended_blocks_opponents_insert');
select tests.authenticate_as_persona('coach');
select throws_ok($$insert into public.competitions (name, season_id) select 'C', id from public.seasons limit 1$$, '42501', null, 'suspended_blocks_competitions_insert');
select tests.clear_authentication();
update public.club_entitlements set billing_status = 'active';

-- ══ Players: staff can edit existing juniors while the juniors feature is off ═════════════════════
update public.club_entitlements set features = '{"professional_scoring":true,"analytics":true,"shop":true,"juniors":false}';
select tests.authenticate_as_persona('coach');
select is(pg_temp.rows_changed(format($$update public.players set playing_role = 'batter' where id = %L$$, tests.player_id('junior'))), 1::bigint, 'coach_edits_junior_with_feature_off');
select is(pg_temp.rows_changed(format($$update public.players set archived_at = now() where id = %L$$, tests.player_id('junior'))), 1::bigint, 'coach_archives_junior_with_feature_off');
select tests.expect_error(format($$update public.players set is_junior = true where id = %L$$, tests.player_id('player')), 'FEATURE_DISABLED');
select throws_ok($$insert into public.players (first_name, last_name, is_junior) values ('New', 'Junior', true)$$, '42501', null, 'feature_off_blocks_new_junior');
select tests.clear_authentication();
update public.club_entitlements set features = '{"professional_scoring":true,"analytics":true,"shop":true,"juniors":true}';
update public.players set archived_at = null where id = tests.player_id('junior');

-- ══ Empty phone is "no phone" ═════════════════════════════════════════════════════════════════════
select tests.authenticate_as_persona('player');
select lives_ok(format($$select public.update_my_player_private(%L, '{"phone":""}')$$, tests.player_id('player')), 'empty_phone_accepted_via_rpc');
select is((select phone from public.player_private where player_id = tests.player_id('player')), null, 'empty_phone_stored_as_null');
select lives_ok(format($$update public.player_private set phone = '  ', email = '' where player_id = %L$$, tests.player_id('player')), 'blank_phone_accepted_direct');
select tests.clear_authentication();

-- ══ give_consent dedupe ═══════════════════════════════════════════════════════════════════════════
select tests.authenticate_as_persona('player');
select public.give_consent(tests.player_id('player'), 'photo', 'v1');
select public.give_consent(tests.player_id('player'), 'photo', 'v1');
select is((select count(*) from public.consents where subject_player_id = tests.player_id('player') and kind = 'photo' and version = 'v1'),
  1::bigint, 'give_consent_twice_is_noop');
select public.give_consent(tests.player_id('player'), 'photo', 'v2');
select is((select count(*) from public.consents where subject_player_id = tests.player_id('player') and kind = 'photo'),
  2::bigint, 'new_version_is_a_new_consent');
select public.withdraw_consent((select id from public.consents where subject_player_id = tests.player_id('player') and version = 'v1'));
select public.give_consent(tests.player_id('player'), 'photo', 'v1');
select is((select count(*) from public.consents where subject_player_id = tests.player_id('player') and version = 'v1'),
  2::bigint, 'give_after_withdraw_inserts_again');
select tests.clear_authentication();

-- ══ Claims ═════════════════════════════════════════════════════════════════════════════════════════
-- A junior that is already linked: a stranger gets FORBIDDEN (permission first), never CLAIM_EXISTS.
update public.players set user_id = tests.user_id('shop') where id = tests.player_id('junior');
select tests.authenticate_as_persona('scorer');
select tests.expect_error(format($$select public.submit_claim(%L, null)$$, tests.player_id('junior')), 'FORBIDDEN');
select tests.clear_authentication();
update public.players set user_id = null where id = tests.player_id('junior');
-- Approving a claim for a player archived since is refused.
insert into public.players (id, first_name, last_name) values ('00000000-0000-0000-0000-0000000000b1', 'Claim', 'Able');
select tests.authenticate_as_persona('scorer');
select public.submit_claim('00000000-0000-0000-0000-0000000000b1', null);
select tests.clear_authentication();
update public.players set archived_at = now() where id = '00000000-0000-0000-0000-0000000000b1';
select tests.authenticate_as_persona('admin');
select tests.expect_error(format($$select public.review_claim(%L, true, null)$$,
  (select id from public.player_claims where player_id = '00000000-0000-0000-0000-0000000000b1')), 'NOT_FOUND');
select lives_ok(format($$select public.review_claim(%L, false, 'archived')$$,
  (select id from public.player_claims where player_id = '00000000-0000-0000-0000-0000000000b1')), 'archived_claim_can_be_rejected');
select tests.clear_authentication();

-- ══ Reliability includes players with no responses ═════════════════════════════════════════════════
insert into public.seasons (id, name, start_date, end_date) values ('00000000-0000-0000-0000-0000000000c1', 'Rel', '2030-01-01', '2030-12-31');
insert into public.availability_windows (season_id, title, starts_on, ends_on, deadline)
  values ('00000000-0000-0000-0000-0000000000c1', 'Rel window', current_date + 5, current_date + 6, now() + interval '3 days');
select tests.authenticate_as_persona('coach');
select is((select total_windows from public.player_reliability where player_id = tests.player_id('player')
            and season_id = '00000000-0000-0000-0000-0000000000c1'), 0::bigint, 'reliability_zero_response_row_for_coach');
select is((select availability_rate from public.player_reliability where player_id = tests.player_id('player')
            and season_id = '00000000-0000-0000-0000-0000000000c1'), null, 'reliability_zero_response_rate_null');
select tests.authenticate_as_persona('other_player');
select is((select count(*) from public.player_reliability where player_id <> tests.player_id('other_player')), 0::bigint,
  'reliability_zero_rows_not_leaked_to_other_players');
select tests.clear_authentication();

-- ══ Commerce ═══════════════════════════════════════════════════════════════════════════════════════
select throws_ok($$insert into public.products (name, category, price_cents, sizes) values ('Shirt', 'kit', 100, array['S', null])$$,
  '23514', null, 'null_size_element_rejected');
insert into public.products (name, category, membership_tier, price_cents) values ('Tier A', 'membership', 'senior', 1000);
insert into public.products (name, category, price_cents, sizes) values ('Shirt', 'kit', 2000, array['S','M']);
create function pg_temp.p(n text) returns uuid language sql stable as $$ select id from public.products where name = n $$;
create function pg_temp.oid(k text) returns uuid language sql stable as $$ select (v::jsonb ->> 'order_id')::uuid from t where t.k = oid.k $$;
create function pg_temp.buy(k text, prod text, pl uuid) returns void language sql as $$
  insert into t select k, public.create_order(jsonb_build_array(jsonb_build_object('product_id', pg_temp.p(prod), 'qty', 1,
    'size', case when prod = 'Shirt' then 'M' end)), '{"name":"B","email":"b@example.com"}'::jsonb, pl)::text;
$$;
grant execute on all functions in schema pg_temp to anon, authenticated;

select tests.authenticate_as_persona('player');
select pg_temp.buy('m1', 'Tier A', tests.player_id('player'));
select pg_temp.buy('kit', 'Shirt', null);
select is((select membership_tier from public.order_items where order_id = pg_temp.oid('m1')), 'senior', 'order_item_records_membership_tier');
select is((select membership_tier from public.order_items where order_id = pg_temp.oid('kit')), null, 'kit_item_has_no_membership_tier');
select ok((select updated_at is not null from public.orders where id = pg_temp.oid('kit')), 'orders_updated_at_selectable');
select tests.clear_authentication();

-- Lifecycle needs the shop feature
update public.club_entitlements set features = '{"professional_scoring":true,"analytics":true,"shop":false,"juniors":true}';
select tests.authenticate_as_persona('shop');
select tests.expect_error(format($$select public.mark_order_paid(%L, 'x')$$, pg_temp.oid('kit')), 'FEATURE_DISABLED');
select tests.expect_error(format($$select public.cancel_order(%L, 'x')$$, pg_temp.oid('kit')), 'FEATURE_DISABLED');
select tests.authenticate_as_persona('admin');
select tests.expect_error(format($$select public.refund_order(%L, 'x')$$, pg_temp.oid('kit')), 'FEATURE_DISABLED');
select tests.clear_authentication();
update public.club_entitlements set features = '{"professional_scoring":true,"analytics":true,"shop":true,"juniors":true}';

-- MFA applies to the shop capability on lifecycle RPCs
update public.club_settings set require_admin_mfa = true;
select tests.authenticate_as('shop', 'aal1');
select tests.expect_error(format($$select public.mark_order_paid(%L, 'x')$$, pg_temp.oid('kit')), 'FORBIDDEN');
select tests.authenticate_as('shop', 'aal2');
select lives_ok(format($$select public.mark_order_paid(%L, 'x')$$, pg_temp.oid('kit')), 'shop_aal2_marks_paid_with_mfa_on');
select tests.clear_authentication();
update public.club_settings set require_admin_mfa = false;

-- Renewal after expiry starts a fresh year from now (no gap-filling, no link to the lapsed period)
select tests.authenticate_as_persona('shop');
select public.mark_order_paid(pg_temp.oid('m1'), 'EFT-1');
select tests.clear_authentication();
update public.memberships set status = 'expired', valid_from = now() - interval '2 years', valid_until = now() - interval '1 year'
 where order_id = pg_temp.oid('m1');
select tests.authenticate_as_persona('player');
select pg_temp.buy('m2', 'Tier A', tests.player_id('player'));
select tests.authenticate_as_persona('shop');
select public.mark_order_paid(pg_temp.oid('m2'), 'EFT-2');
select tests.clear_authentication();
select is((select status || '|' || (valid_from = now())::text || '|' || (valid_until = now() + interval '1 year')::text
                || '|' || (renews_membership_id is null)::text
             from public.memberships where order_id = pg_temp.oid('m2')),
  'active|true|true|true', 'renewal_after_expiry_starts_from_now');

-- Guardian reads orders for an unclaimed dependant, not for one that has claimed its own login
insert into public.orders (reference, player_id, customer_name, customer_email, amount_total_cents)
  values ('REF-DEP-1', tests.player_id('junior'), 'Dep', 'dep@example.com', 100);
select tests.authenticate_as_persona('guardian');
select is((select count(*) from public.orders where reference = 'REF-DEP-1'), 1::bigint, 'guardian_reads_unclaimed_dependant_order');
select tests.clear_authentication();
update public.players set user_id = tests.user_id('shop') where id = tests.player_id('junior');
select tests.authenticate_as_persona('guardian');
select is((select count(*) from public.orders where reference = 'REF-DEP-1'), 0::bigint, 'guardian_cannot_read_claimed_dependant_order');
select tests.clear_authentication();
update public.players set user_id = null where id = tests.player_id('junior');

-- ══ Content ═══════════════════════════════════════════════════════════════════════════════════════
select tests.authenticate_as_persona('admin');
insert into public.articles (slug, title, author_id) values ('forced-author', 'T', tests.user_id('coach'));
select is((select author_id from public.articles where slug = 'forced-author'), tests.user_id('admin'), 'article_author_forced_to_caller');
select throws_ok($$insert into public.articles (slug, title, cover_image_path) values ('bad-cover', 'T', 'https://evil.example/x.png')$$,
  'P0001', 'INVALID_INPUT', 'article_external_cover_rejected');
select throws_ok($$insert into public.articles (slug, title, cover_image_path) values ('js-cover', 'T', 'javascript:alert(1)')$$,
  'P0001', 'INVALID_INPUT', 'article_javascript_cover_rejected');
select lives_ok($$insert into public.articles (slug, title, cover_image_path) values ('ok-cover', 'T', 'http://127.0.0.1:54321/storage/v1/object/public/news-images/u/a.png')$$, 'article_news_images_url_cover_ok');
select lives_ok($$insert into public.articles (slug, title, cover_image_path) values ('path-cover', 'T', 'u/a.png')$$, 'article_storage_path_cover_ok');
select tests.clear_authentication();

-- ══ Audit attribution and meta parsing ═══════════════════════════════════════════════════════════
-- Every RPC implementation names ITSELF in begin_rpc (a copy-pasted name would mis-attribute its writes).
select is(
  (select array_agg(p.proname::text order by p.proname) from pg_proc p
    where p.pronamespace = 'private'::regnamespace and p.proname like '%\_impl'
      and p.prosrc !~ ('begin_rpc\(''' || regexp_replace(p.proname, '_impl$', '') || '''\)')
      -- helper-delegating impls (the shared lock_order_for helper receives the rpc name)
      and p.proname <> all (array['mark_order_paid_impl','fulfil_order_impl','cancel_order_impl','refund_order_impl'])),
  null, 'each_impl_begin_rpc_names_itself');
select is(
  (select array_agg(j.jobname order by j.jobname) from cron.job j
    where j.command !~ 'set_config\(''app\.source'', ''(cron|script):[a-z_]+'', true\)'),
  null, 'each_cron_job_sets_a_named_source');

select * from finish();
rollback;
