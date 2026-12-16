-- Modules (roadmap 1.1): the public module list, and what still works while a module is off.
begin;
select plan(22);

select tests.make_persona('player');
select tests.make_persona('other_player');
select tests.make_persona('shop');
select tests.make_persona('coach');
select tests.make_persona('admin');

create temp table t (k text primary key, v text);
grant select, insert, update on t to anon, authenticated;
insert into public.products (name, category, price_cents) values ('Mod cap', 'kit', 10000);
create function pg_temp.oid(k text) returns uuid language sql stable as $$ select (v::jsonb ->> 'order_id')::uuid from t where t.k = oid.k $$;
create function pg_temp.buy() returns text language sql as $$
  select public.create_order(jsonb_build_array(jsonb_build_object('product_id', (select id from public.products where name = 'Mod cap'), 'qty', 1)),
    '{"name":"Pat Player","email":"pat@example.com"}'::jsonb)::text $$;
create function pg_temp.status(k text) returns text language sql stable security definer as $$ select status from public.orders where id = pg_temp.oid(k) $$;
grant execute on all functions in schema pg_temp to anon, authenticated;

-- ══ The public list ════════════════════════════════════════════════════════════════════════════════
update public.club_entitlements set features = '{"shop":true,"analytics":false,"juniors":true}';
select tests.authenticate_as_anon();
select is(public.enabled_modules(), array['shop', 'juniors'], 'anon_reads_enabled_modules');
select throws_ok($$select * from public.club_entitlements$$, '42501', null, 'anon_still_cannot_read_entitlements');
select tests.authenticate_as_persona('player');
select is(public.enabled_modules(), array['shop', 'juniors'], 'member_reads_enabled_modules');
select tests.clear_authentication();
update public.club_entitlements set features = '{}';
select tests.authenticate_as_anon();
select is(public.enabled_modules(), '{}'::text[], 'no_features_is_empty_not_null');
select tests.clear_authentication();

-- ══ Shop off: no new orders, existing ones can be finished ═════════════════════════════════════════
update public.club_entitlements set features = '{"shop":true,"juniors":true}';
select tests.authenticate_as_persona('player');
insert into t select k, pg_temp.buy() from unnest(array['pay', 'cancel', 'refund', 'open']) k;
select tests.clear_authentication();
update public.club_entitlements set features = '{"shop":false,"juniors":true}';

select tests.authenticate_as_persona('player');
select tests.expect_error($$select pg_temp.buy()$$, 'FEATURE_DISABLED');
select lives_ok(format($$select public.request_payment_proof_upload(%L, null, 'image/png', 1234)$$, pg_temp.oid('pay')),
  'proof_upload_allowed_for_existing_order');
-- Past the module check: the (never uploaded) file is what is refused.
select tests.expect_error(format($$select public.attach_payment_proof(%L, null, 'nope')$$, pg_temp.oid('pay')), 'INVALID_INPUT');
select tests.authenticate_as_persona('shop');
select lives_ok(format($$select public.mark_order_paid(%L, 'EFT-1')$$, pg_temp.oid('pay')), 'existing_order_can_be_paid');
select lives_ok(format($$select public.fulfil_order(%L)$$, pg_temp.oid('pay')), 'existing_order_can_be_fulfilled');
select lives_ok(format($$select public.cancel_order(%L, 'x')$$, pg_temp.oid('cancel')), 'existing_order_can_be_cancelled');
select public.mark_order_paid(pg_temp.oid('refund'), 'EFT-2');
select tests.authenticate_as_persona('admin');
select lives_ok(format($$select public.refund_order(%L, 'x')$$, pg_temp.oid('refund')), 'existing_order_can_be_refunded');
select is(pg_temp.status('pay') || ',' || pg_temp.status('cancel') || ',' || pg_temp.status('refund'),
  'fulfilled,cancelled,refunded', 'orders_reached_their_end_state');
select tests.clear_authentication();
update public.club_entitlements set billing_status = 'suspended';
select tests.authenticate_as_persona('shop');
select tests.expect_error(format($$select public.mark_order_paid(%L, 'x')$$, pg_temp.oid('open')), 'CLUB_SUSPENDED');
select tests.clear_authentication();
update public.club_entitlements set billing_status = 'active';

-- ══ Reminders stop with their module ═══════════════════════════════════════════════════════════════
insert into public.memberships (player_id, user_id, tier, status, valid_from, valid_until)
values (tests.player_id('player'), tests.user_id('player'), 'senior', 'active', now() - interval '360 days', now() + interval '5 days');
select is(private.send_membership_reminders(), 0, 'no_membership_reminder_when_shop_off');
select is((select count(*)::int from public.notifications where type = 'membership_expiring'), 0, 'no_membership_notification_when_shop_off');
-- A membership that ends while the shop is off still ends; nobody is told to renew in a shop that is closed.
insert into public.memberships (player_id, user_id, tier, status, valid_from, valid_until)
values (tests.player_id('other_player'), tests.user_id('other_player'), 'senior', 'active', now() - interval '366 days', now() - interval '1 day');
select private.expire_memberships();
select is((select status from public.memberships where player_id = tests.player_id('other_player')), 'expired', 'membership_still_expires_when_shop_off');
select is((select count(*)::int from public.notifications where type = 'membership_expired'), 0, 'no_expiry_notice_when_shop_off');
update public.club_entitlements set features = '{"shop":true,"memberships":true,"juniors":false}';
select is(private.send_membership_reminders(), 1, 'membership_reminder_resumes');
update public.memberships set status = 'active' where player_id = tests.player_id('other_player');
select private.expire_memberships();
select is((select count(*)::int from public.notifications where type = 'membership_expired' and user_id = tests.user_id('other_player')), 1, 'expiry_notice_resumes');

insert into public.safeguarding_checks (subject_user_id, check_type, issued_on, expires_on)
values (tests.user_id('coach'), 'nrso', current_date - 300, current_date + 5);
select is(private.send_safeguarding_reminders(), 0, 'no_safeguarding_reminder_when_juniors_off');
select is((select count(*)::int from public.notifications where type like 'safeguarding%'), 0, 'no_safeguarding_notification_when_juniors_off');
update public.club_entitlements set features = '{"shop":true,"juniors":true}';
select is(private.send_safeguarding_reminders(), 1, 'safeguarding_reminder_resumes');

select * from finish();
rollback;
