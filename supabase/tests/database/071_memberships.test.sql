begin;
select plan(57);

select tests.make_persona('player');
select tests.make_persona('other_player');
select tests.make_persona('guardian');
select tests.make_persona('shop');
select tests.make_persona('scorer');
select tests.make_persona('coach');
select tests.make_persona('admin');

create temp table notif_log (user_id uuid, type text, idempotency_key text);
create or replace function private.notify(user_id uuid, type text, title text, body text, data jsonb, idempotency_key text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into pg_temp.notif_log values (notify.user_id, notify.type, notify.idempotency_key);
end $$;
grant select, insert on notif_log to authenticated;

insert into public.products (name, category, membership_tier, price_cents) values
  ('Senior membership', 'membership', 'senior', 120000),
  ('Junior membership', 'membership', 'junior', 60000);
insert into public.products (name, category, price_cents) values ('Cap', 'kit', 5000);
create temp table t (k text primary key, v text);
grant select, insert, update on t to anon, authenticated;
create function pg_temp.p(n text) returns uuid language sql stable as $$ select id from public.products where name = n $$;
create function pg_temp.oid(k text) returns uuid language sql stable as $$ select (v::jsonb ->> 'order_id')::uuid from t where t.k = oid.k $$;
-- buy(persona, product, player) creates an order as that persona and records it under key.
create function pg_temp.buy(k text, prod text, pl uuid) returns void language sql as $$
  insert into t select k, public.create_order(jsonb_build_array(jsonb_build_object('product_id', pg_temp.p(prod), 'qty', 1)),
    '{"name":"B","email":"b@example.com"}'::jsonb, pl)::text;
$$;
grant execute on all functions in schema pg_temp to anon, authenticated;

select tests.authenticate_as_persona('player');
select pg_temp.buy('m1', 'Senior membership', tests.player_id('player'));
select pg_temp.buy('kit', 'Cap', null);
select tests.clear_authentication();

-- only shop/admin may mark paid
select tests.authenticate_as_persona('scorer');
select tests.expect_error($$select public.mark_order_paid(pg_temp.oid('m1'), 'EFT-1')$$, 'FORBIDDEN');
select tests.expect_error($$select public.fulfil_order(pg_temp.oid('m1'))$$, 'FORBIDDEN');
select tests.expect_error($$select public.cancel_order(pg_temp.oid('m1'), 'x')$$, 'FORBIDDEN');
select tests.authenticate_as_persona('coach');
select tests.expect_error($$select public.mark_order_paid(pg_temp.oid('m1'), 'EFT-1')$$, 'FORBIDDEN');
select tests.authenticate_as_persona('player');
select tests.expect_error($$select public.mark_order_paid(pg_temp.oid('m1'), 'EFT-1')$$, 'FORBIDDEN');
select tests.clear_authentication();
select is((select status from public.orders where id = pg_temp.oid('m1')), 'pending_payment', 'non_shop_cannot_mark_paid');

-- shop_marks_paid_activates_membership
select tests.authenticate_as_persona('shop');
select lives_ok($$select public.mark_order_paid(pg_temp.oid('m1'), 'EFT-1')$$, 'shop_marks_paid');
select tests.clear_authentication();
select is((select status || '/' || payment_ref from public.orders where id = pg_temp.oid('m1')), 'paid/EFT-1', 'order_paid_with_ref');
select ok((select paid_at is not null from public.orders where id = pg_temp.oid('m1')), 'paid_at_set');
select is((select status from public.memberships where order_id = pg_temp.oid('m1')), 'active', 'shop_marks_paid_activates_membership');
select is((select valid_until from public.memberships where order_id = pg_temp.oid('m1')), now() + interval '1 year', 'membership_valid_one_year');
select is((select count(*) from notif_log where type = 'order_paid' and user_id = tests.user_id('player')
            and idempotency_key = 'order_paid:' || pg_temp.oid('m1') || ':' || tests.user_id('player')), 1::bigint, 'paid_notifies_owner');
select ok(private.has_active_membership(tests.player_id('player')), 'has_active_membership_true_when_paid');
select ok(not private.has_active_membership(tests.player_id('other_player')), 'has_active_membership_false_without_membership');

-- mark_paid_twice: no double extension
select tests.authenticate_as_persona('shop');
select tests.expect_error($$select public.mark_order_paid(pg_temp.oid('m1'), 'EFT-1')$$, 'INVALID_TRANSITION');
select tests.clear_authentication();
select is((select valid_until from public.memberships where order_id = pg_temp.oid('m1')), now() + interval '1 year', 'mark_paid_twice_does_not_extend');

-- fulfil
select tests.authenticate_as_persona('shop');
select tests.expect_error($$select public.fulfil_order(pg_temp.oid('kit'))$$, 'INVALID_TRANSITION');
select lives_ok($$select public.mark_order_paid(pg_temp.oid('kit'), null)$$, 'kit_order_marked_paid');
select is((select count(*) from public.memberships where order_id = pg_temp.oid('kit')), 0::bigint, 'kit_order_has_no_membership');
select lives_ok($$select public.fulfil_order(pg_temp.oid('kit'))$$, 'paid_to_fulfilled');
select tests.expect_error($$select public.fulfil_order(pg_temp.oid('kit'))$$, 'INVALID_TRANSITION');
select tests.clear_authentication();

-- cancelled_to_paid + cancel revokes pending membership
select tests.authenticate_as_persona('other_player');
select pg_temp.buy('m2', 'Senior membership', tests.player_id('other_player'));
select tests.authenticate_as_persona('shop');
select lives_ok($$select public.cancel_order(pg_temp.oid('m2'), 'changed mind')$$, 'shop_cancels_pending');
select tests.expect_error($$select public.mark_order_paid(pg_temp.oid('m2'), 'EFT-2')$$, 'INVALID_TRANSITION');
select tests.expect_error($$select public.cancel_order(pg_temp.oid('m1'), 'x')$$, 'INVALID_TRANSITION');
select tests.clear_authentication();
select is((select status from public.memberships where order_id = pg_temp.oid('m2')), 'cancelled', 'cancel_cancels_pending_membership');
select is((select count(*) from notif_log where type = 'order_cancelled' and idempotency_key = 'order_cancelled:' || pg_temp.oid('m2') || ':' || tests.user_id('other_player')),
  1::bigint, 'cancel_notifies_owner');

-- renewal_extends_from_current_expiry
select tests.authenticate_as_persona('player');
select pg_temp.buy('m3', 'Senior membership', tests.player_id('player'));
select tests.authenticate_as_persona('shop');
select public.mark_order_paid(pg_temp.oid('m3'), 'EFT-3');
select tests.clear_authentication();
select is((select valid_from from public.memberships where order_id = pg_temp.oid('m3')), now() + interval '1 year', 'renewal_starts_at_current_expiry');
select is((select valid_until from public.memberships where order_id = pg_temp.oid('m3')), now() + interval '2 years', 'renewal_extends_from_current_expiry');
select is((select count(*) from public.memberships where player_id = tests.player_id('player') and status = 'active'), 1::bigint, 'one_active_membership_per_player');

-- refund: admin only, cancels membership, renewal refund restores previous period
select tests.authenticate_as_persona('shop');
select tests.expect_error($$select public.refund_order(pg_temp.oid('m3'), 'x')$$, 'FORBIDDEN');
select tests.authenticate_as_persona('admin');
select tests.expect_error($$select public.refund_order(pg_temp.oid('m2'), 'x')$$, 'INVALID_TRANSITION');
select lives_ok($$select public.refund_order(pg_temp.oid('m3'), 'duplicate payment')$$, 'admin_refunds_renewal');
select tests.clear_authentication();
select is((select status from public.memberships where order_id = pg_temp.oid('m3')), 'cancelled', 'refund_cancels_membership');
select is((select status || '/' || valid_until::text from public.memberships where order_id = pg_temp.oid('m1')), 'active/' || (now() + interval '1 year')::text,
  'refunded_renewal_restores_previous_period');
select is((select count(*) from notif_log where type = 'order_refunded' and idempotency_key = 'order_refunded:' || pg_temp.oid('m3') || ':' || tests.user_id('player')),
  1::bigint, 'refund_notifies_owner');
select tests.authenticate_as_persona('admin');
select lives_ok($$select public.refund_order(pg_temp.oid('kit'), 'returned')$$, 'fulfilled_order_refundable');
select lives_ok($$select public.refund_order(pg_temp.oid('m1'), 'goodwill')$$, 'admin_refunds_membership_order');
select tests.clear_authentication();
select ok(not private.has_active_membership(tests.player_id('player')), 'refund_ends_membership');

-- junior: guardian-bought membership counts for the junior
select tests.authenticate_as_persona('guardian');
select pg_temp.buy('mj', 'Junior membership', tests.player_id('junior'));
select tests.authenticate_as_persona('shop');
select public.mark_order_paid(pg_temp.oid('mj'), 'EFT-J');
select tests.clear_authentication();
select ok(private.has_active_membership(tests.player_id('junior')), 'guardian_bought_membership_counts_for_junior');

-- memberships RLS and player_membership_status view
select tests.authenticate_as_persona('guardian');
select is((select count(*) from public.memberships), 1::bigint, 'guardian_reads_dependant_membership');
select is((select is_member from public.player_membership_status where player_id = tests.player_id('junior')), true, 'status_view_guardian_sees_dependant');
select tests.authenticate_as_persona('scorer');
select is((select count(*) from public.memberships), 0::bigint, 'scorer_cannot_read_memberships');
select is((select count(*) from public.player_membership_status), 0::bigint, 'scorer_cannot_read_membership_status');
select tests.authenticate_as_persona('coach');
select is((select is_member from public.player_membership_status where player_id = tests.player_id('junior')), true, 'coach_reads_membership_status');
select tests.authenticate_as_persona('player');
select throws_ok($$update public.memberships set valid_until = now() + interval '50 years'$$, '42501', null, 'no_direct_membership_update');
select tests.clear_authentication();

-- renewal chain A <- B <- C: refunds only from the latest backwards, coverage right at each step
select tests.authenticate_as_persona('other_player');
select pg_temp.buy('ca', 'Senior membership', tests.player_id('other_player'));
select pg_temp.buy('cb', 'Senior membership', tests.player_id('other_player'));
select pg_temp.buy('cc', 'Senior membership', tests.player_id('other_player'));
select tests.authenticate_as_persona('shop');
select public.mark_order_paid(pg_temp.oid('ca'), 'A');
select public.mark_order_paid(pg_temp.oid('cb'), 'B');
select public.mark_order_paid(pg_temp.oid('cc'), 'C');
select tests.authenticate_as_persona('admin');
select tests.expect_error($$select public.refund_order(pg_temp.oid('cb'), 'x')$$, 'INVALID_TRANSITION');
select tests.expect_error($$select public.refund_order(pg_temp.oid('ca'), 'x')$$, 'INVALID_TRANSITION');
select lives_ok($$select public.refund_order(pg_temp.oid('cc'), 'x')$$, 'chain_refund_latest_first');
select tests.clear_authentication();
select is((select status from public.memberships where order_id = pg_temp.oid('cb')), 'active', 'chain_refund_c_restores_b');
select tests.authenticate_as_persona('admin');
select lives_ok($$select public.refund_order(pg_temp.oid('cb'), 'x')$$, 'chain_refund_b');
select tests.clear_authentication();
select is((select status || '/' || valid_until::text from public.memberships where order_id = pg_temp.oid('ca')),
  'active/' || (now() + interval '1 year')::text, 'chain_refund_b_restores_a');
select tests.authenticate_as_persona('admin');
select lives_ok($$select public.refund_order(pg_temp.oid('ca'), 'x')$$, 'chain_refund_a');
select tests.clear_authentication();
select ok(not private.has_active_membership(tests.player_id('other_player')), 'chain_fully_refunded_no_membership');

-- expiry cron
select is((select schedule from cron.job where jobname = 'membership-expiry'), '30 0 * * *', 'expiry_cron_registered');
select ok((select command like '%app.source%' from cron.job where jobname = 'membership-expiry'), 'expiry_cron_sets_app_source');
update public.memberships set valid_from = now() - interval '2 years', valid_until = now() - interval '1 day' where order_id = pg_temp.oid('mj');
select private.expire_memberships();
select is((select status from public.memberships where order_id = pg_temp.oid('mj')), 'expired', 'expiry_marks_lapsed_membership');

-- Final review (9): payment and refund take the per-player advisory lock before any membership row lock, so a
-- concurrent payment and refund for the same player cannot deadlock.
select is(
  (select array_agg(p.proname::text order by p.proname) from pg_proc p
    where p.oid in ('private.mark_order_paid_impl(uuid, text, text, int, date, text)'::regprocedure, 'private.refund_order_impl(uuid, text)'::regprocedure)
      and not (strpos(p.prosrc, 'pg_advisory_xact_lock') between 1 and strpos(p.prosrc, 'for update'))),
  null,
  'membership_advisory_lock_precedes_row_locks');

select * from finish();
rollback;
