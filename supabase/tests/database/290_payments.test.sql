begin;
select plan(74);

select tests.make_persona('player');
select tests.make_persona('other_player');
select tests.make_persona('shop');
select tests.make_persona('coach');
select tests.make_persona('admin');

create temp table t (k text primary key, v text);
grant select, insert, update on t to anon, authenticated;
insert into public.products (name, category, price_cents) values ('Pay cap', 'kit', 10000);
create function pg_temp.tv(k text) returns text language sql stable as $$ select v from t where k = tv.k $$;
create function pg_temp.oid(k text) returns uuid language sql stable as $$ select (v::jsonb ->> 'order_id')::uuid from t where t.k = oid.k $$;
create function pg_temp.tok(k text) returns text language sql stable as $$ select v::jsonb ->> 'guest_access_token' from t where t.k = tok.k $$;
create function pg_temp.o(k text) returns public.orders language sql stable security definer as $$ select * from public.orders where id = pg_temp.oid(k) $$;
create function pg_temp.cap() returns uuid language sql stable as $$ select id from public.products where name = 'Pay cap' $$;
-- Puts a file in the proof bucket the way the storage API would (as the table owner; policies are tested apart).
create function pg_temp.fake_upload(p text, mime text default 'image/png', size int default 1234) returns void language sql as $$
  insert into storage.objects (bucket_id, name, metadata) values ('payment-proofs', p, jsonb_build_object('mimetype', mime, 'size', size)) $$;
grant execute on all functions in schema pg_temp to anon, authenticated;

select private.configure_email('resend', 'Test CC <noreply@club.test>', 're_test_key', 'https://club.test');

-- Orders: a guest order, a member order (player), a second member order for the receipt, and a mismatch order.
select tests.set_client_ip('10.0.1.1');
select tests.authenticate_as_anon();
insert into t select 'guest', public.create_order(jsonb_build_array(jsonb_build_object('product_id', pg_temp.cap(), 'qty', 1)),
  '{"name":"Gary Guest","email":"gary@example.com"}'::jsonb)::text;
insert into t select 'guest2', public.create_order(jsonb_build_array(jsonb_build_object('product_id', pg_temp.cap(), 'qty', 1)),
  '{"name":"Gina Guest","email":"gina@example.com"}'::jsonb)::text;
select tests.authenticate_as_persona('player');
insert into t select 'member', public.create_order(jsonb_build_array(jsonb_build_object('product_id', pg_temp.cap(), 'qty', 1)),
  '{"name":"Pat Player","email":"pat@example.com"}'::jsonb)::text;
insert into t select 'member2', public.create_order(jsonb_build_array(jsonb_build_object('product_id', pg_temp.cap(), 'qty', 2)),
  '{"name":"Pat Player","email":"pat@example.com"}'::jsonb)::text;
select tests.clear_authentication();

-- ══ Upload ticket: who may ask ═════════════════════════════════════════════════════════════════════
select tests.authenticate_as_anon();
select tests.expect_error(format($$select public.request_payment_proof_upload('%s', 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', 'image/png', 1000)$$, pg_temp.oid('guest')), 'NOT_FOUND');
select tests.expect_error(format($$select public.request_payment_proof_upload('%s', null, 'image/png', 1000)$$, pg_temp.oid('guest')), 'NOT_FOUND');
select tests.expect_error(format($$select public.request_payment_proof_upload('%s', %L, 'image/png', 1000)$$, pg_temp.oid('guest'), pg_temp.tok('guest2')), 'NOT_FOUND');
select tests.expect_error(format($$select public.request_payment_proof_upload('%s', %L, 'image/gif', 1000)$$, pg_temp.oid('guest'), pg_temp.tok('guest')), 'INVALID_INPUT');
select tests.expect_error(format($$select public.request_payment_proof_upload('%s', %L, 'image/png', 5242881)$$, pg_temp.oid('guest'), pg_temp.tok('guest')), 'INVALID_INPUT');
select tests.expect_error(format($$select public.request_payment_proof_upload('%s', %L, 'image/png', 0)$$, pg_temp.oid('guest'), pg_temp.tok('guest')), 'INVALID_INPUT');
insert into t select 'gticket', public.request_payment_proof_upload(pg_temp.oid('guest'), pg_temp.tok('guest'), 'image/png', 1000)::text;
select tests.clear_authentication();
select matches(pg_temp.tv('gticket')::jsonb ->> 'path', '^' || pg_temp.oid('guest')::text || '/[0-9a-f-]{36}\.png$', 'guest_token_gets_ticket_under_order_folder');

select tests.authenticate_as_persona('other_player');
select tests.expect_error(format($$select public.request_payment_proof_upload('%s', null, 'image/png', 1000)$$, pg_temp.oid('member')), 'NOT_FOUND');
select tests.authenticate_as_persona('coach');
select tests.expect_error(format($$select public.request_payment_proof_upload('%s', null, 'image/png', 1000)$$, pg_temp.oid('member')), 'NOT_FOUND');
select tests.authenticate_as_persona('player');
insert into t select 'mticket', public.request_payment_proof_upload(pg_temp.oid('member'), null, 'application/pdf', 1000)::text;
select matches(pg_temp.tv('mticket')::jsonb ->> 'path', '\.pdf$', 'owner_gets_ticket_without_token');
select tests.clear_authentication();

-- ══ Bucket policies: only a ticketed path is writable ═════════════════════════════════════════════
select is((select public from storage.buckets where id = 'payment-proofs'), false, 'bucket_is_private');
select is((select file_size_limit from storage.buckets where id = 'payment-proofs'), 5242880::bigint, 'bucket_limit_5mb');
select tests.authenticate_as_anon();
select throws_ok(format($$insert into storage.objects (bucket_id, name, metadata) values ('payment-proofs', '%s/%s.png', '{}')$$,
  pg_temp.oid('guest'), gen_random_uuid()), '42501', null, 'anon_cannot_write_without_ticket');
select lives_ok(format($$insert into storage.objects (bucket_id, name, metadata) values ('payment-proofs', %L, jsonb_build_object('mimetype','image/png','size',1234))$$,
  pg_temp.tv('gticket')::jsonb ->> 'path'), 'anon_can_write_ticketed_path');
select tests.authenticate_as_persona('other_player');
select throws_ok(format($$insert into storage.objects (bucket_id, name, metadata) values ('payment-proofs', %L, '{}')$$,
  pg_temp.oid('member')::text || '/' || gen_random_uuid() || '.png'), '42501', null, 'member_cannot_write_without_ticket');
select tests.clear_authentication();

-- ══ Attach ═════════════════════════════════════════════════════════════════════════════════════════
select tests.authenticate_as_persona('player');
select tests.expect_error(format($$select public.attach_payment_proof('%s', null, %L)$$, pg_temp.oid('member'), pg_temp.tv('mticket')::jsonb ->> 'path'), 'INVALID_INPUT'); -- nothing uploaded yet
select tests.expect_error(format($$select public.attach_payment_proof('%s', null, '%s/not-a-ticket.png')$$, pg_temp.oid('member'), pg_temp.oid('member')), 'INVALID_INPUT');
select tests.clear_authentication();

select tests.authenticate_as_anon();
select tests.expect_error(format($$select public.attach_payment_proof('%s', %L, %L)$$, pg_temp.oid('guest'), pg_temp.tok('guest2'), pg_temp.tv('gticket')::jsonb ->> 'path'), 'NOT_FOUND');
insert into t select 'gdone', public.attach_payment_proof(pg_temp.oid('guest'), pg_temp.tok('guest'), pg_temp.tv('gticket')::jsonb ->> 'path')::text;
select tests.clear_authentication();
select is((pg_temp.o('guest')).proof_path, pg_temp.tv('gticket')::jsonb ->> 'path', 'guest_proof_recorded_on_order');
select is((pg_temp.o('guest')).proof_content_type, 'image/png', 'proof_content_type_recorded');
select ok((pg_temp.o('guest')).proof_uploaded_at is not null, 'proof_uploaded_at_recorded');
select is(pg_temp.tv('gdone')::jsonb -> 'previous_path', 'null'::jsonb, 'first_upload_has_no_previous');
select tests.authenticate_as_anon();
select tests.expect_error(format($$select public.attach_payment_proof('%s', %L, %L)$$, pg_temp.oid('guest'), pg_temp.tok('guest'), pg_temp.tv('gticket')::jsonb ->> 'path'), 'INVALID_INPUT'); -- ticket is single use
select tests.clear_authentication();

-- Staff (shop + admin) are notified once; nobody else is, and the link goes to the orders page.
select is((select count(*) from public.notifications where type = 'order_proof' and idempotency_key like 'order_proof:' || pg_temp.oid('guest') || ':%'),
  2::bigint, 'shop_and_admin_notified_of_proof');
select is((select array_agg(user_id order by user_id) from public.notifications where type = 'order_proof'),
  (select array_agg(u order by u) from (values (tests.user_id('shop')), (tests.user_id('admin'))) v(u)), 'only_staff_notified');
select is(private.notification_path('order_proof', '{"order_id":"x"}'), '/admin/orders', 'proof_notification_links_orders_page');
select ok((select count(*) from private.outbox where kind = 'notification:order_proof') = 2, 'staff_emailed_about_proof');

-- A wrong type recorded by the storage layer is refused.
select tests.authenticate_as_persona('player');
insert into t select 'mticket2', public.request_payment_proof_upload(pg_temp.oid('member'), null, 'image/jpeg', 1000)::text;
select tests.clear_authentication();
select pg_temp.fake_upload(pg_temp.tv('mticket2')::jsonb ->> 'path', 'image/png');
select tests.authenticate_as_persona('player');
select tests.expect_error(format($$select public.attach_payment_proof('%s', null, %L)$$, pg_temp.oid('member'), pg_temp.tv('mticket2')::jsonb ->> 'path'), 'INVALID_INPUT');
-- A fresh ticket replaces the earlier one (only one outstanding), so use a pdf upload that matches.
insert into t select 'mticket3', public.request_payment_proof_upload(pg_temp.oid('member'), null, 'application/pdf', 1000)::text;
select tests.clear_authentication();
select pg_temp.fake_upload(pg_temp.tv('mticket3')::jsonb ->> 'path', 'application/pdf');
select tests.authenticate_as_persona('player');
insert into t select 'mdone', public.attach_payment_proof(pg_temp.oid('member'), null, pg_temp.tv('mticket3')::jsonb ->> 'path')::text;
select is((pg_temp.o('member')).proof_content_type, 'application/pdf', 'member_proof_recorded');

-- Replacing: the old file is retired.
insert into t select 'mticket4', public.request_payment_proof_upload(pg_temp.oid('member'), null, 'image/png', 1000)::text;
select tests.clear_authentication();
select pg_temp.fake_upload(pg_temp.tv('mticket4')::jsonb ->> 'path');
select tests.authenticate_as_persona('player');
insert into t select 'mdone2', public.attach_payment_proof(pg_temp.oid('member'), null, pg_temp.tv('mticket4')::jsonb ->> 'path')::text;
select is(pg_temp.tv('mdone2')::jsonb ->> 'previous_path', pg_temp.tv('mticket3')::jsonb ->> 'path', 'replacement_returns_previous_path');
select tests.clear_authentication();

-- ══ Reading: buyer and staff only ═════════════════════════════════════════════════════════════════
select pg_temp.fake_upload('zzz/unrelated.png');
select tests.authenticate_as_persona('player');
select is((select count(*) from storage.objects where bucket_id = 'payment-proofs' and name = pg_temp.tv('mticket4')::jsonb ->> 'path'), 1::bigint, 'owner_reads_own_proof');
select is((select count(*) from storage.objects where bucket_id = 'payment-proofs' and name = pg_temp.tv('gticket')::jsonb ->> 'path'), 0::bigint, 'member_cannot_read_other_buyers_proof');
select is((select proof_uploaded_at is not null from public.orders where id = pg_temp.oid('member')), true, 'owner_reads_proof_columns');
select tests.authenticate_as_persona('other_player');
select is((select count(*) from storage.objects where bucket_id = 'payment-proofs' and name <> pg_temp.tv('mticket3')::jsonb ->> 'path'), 0::bigint, 'other_member_reads_no_proof');
select tests.authenticate_as_persona('coach');
select is((select count(*) from storage.objects where bucket_id = 'payment-proofs' and name <> pg_temp.tv('mticket3')::jsonb ->> 'path'), 0::bigint, 'coach_reads_no_proof');
select tests.authenticate_as_persona('shop');
select is((select count(*) from storage.objects where bucket_id = 'payment-proofs' and name <> 'zzz/unrelated.png' and name <> pg_temp.tv('mticket3')::jsonb ->> 'path'), 2::bigint, 'shop_reads_every_proof');
select tests.authenticate_as_persona('admin');
select is((select count(*) from storage.objects where bucket_id = 'payment-proofs' and name <> 'zzz/unrelated.png' and name <> pg_temp.tv('mticket3')::jsonb ->> 'path'), 2::bigint, 'admin_reads_every_proof');
select tests.authenticate_as_anon();
select is((select count(*) from storage.objects where bucket_id = 'payment-proofs' and name <> pg_temp.tv('mticket3')::jsonb ->> 'path'), 0::bigint, 'anon_reads_no_proof');
select throws_ok($$select proof_path from public.orders$$, '42501', null, 'anon_has_no_proof_columns');

-- Delete (the storage API's delete policy asks these; the real API call is covered by the integration test).
select tests.authenticate_as_anon();
select is(private.proof_file_retired(pg_temp.tv('mticket4')::jsonb ->> 'path'), false, 'current_proof_is_not_deletable');
select is(private.proof_file_retired(pg_temp.tv('mticket3')::jsonb ->> 'path'), true, 'replaced_proof_is_deletable');
select is(private.proof_upload_allowed(pg_temp.tv('mticket3')::jsonb ->> 'path'), false, 'used_ticket_no_longer_writable');
select tests.clear_authentication();
select is((select count(*) from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'payment_proofs_delete'), 1::bigint, 'delete_policy_present');

-- ══ Rate limit ═════════════════════════════════════════════════════════════════════════════════════
select tests.set_client_ip('10.0.9.9');
select tests.authenticate_as_anon();
do $$ begin
  for i in 1..10 loop
    perform public.request_payment_proof_upload(pg_temp.oid('guest2'), pg_temp.tok('guest2'), 'image/png', 1000);
  end loop;
end $$;
select tests.expect_error(format($$select public.request_payment_proof_upload('%s', %L, 'image/png', 1000)$$, pg_temp.oid('guest2'), pg_temp.tok('guest2')), 'RATE_LIMITED');
select tests.clear_authentication();
select tests.set_client_ip('10.0.1.1');

-- ══ mark_order_paid: reconciliation details ════════════════════════════════════════════════════════
update public.orders set created_at = now() - interval '10 days' where id = pg_temp.oid('member');
select tests.authenticate_as_persona('player');
select tests.expect_error(format($$select public.mark_order_paid('%s', 'x', 'eft', 10000, current_date, null)$$, pg_temp.oid('member')), 'FORBIDDEN');
select tests.authenticate_as_persona('shop');
select tests.expect_error(format($$select public.mark_order_paid('%s', 'x', 'bitcoin')$$, pg_temp.oid('member')), 'INVALID_INPUT');
select tests.expect_error(format($$select public.mark_order_paid('%s', 'x', 'eft', 9000)$$, pg_temp.oid('member')), 'AMOUNT_MISMATCH');
select tests.expect_error(format($$select public.mark_order_paid('%s', 'x', 'eft', 9000, null, '   ')$$, pg_temp.oid('member')), 'AMOUNT_MISMATCH');
select tests.expect_error(format($$select public.mark_order_paid('%s', 'x', 'eft', -1, null, 'n')$$, pg_temp.oid('member')), 'INVALID_INPUT');
select tests.expect_error(format($$select public.mark_order_paid('%s', 'x', 'eft', 10000, current_date + 2)$$, pg_temp.oid('member')), 'INVALID_INPUT');
select tests.expect_error(format($$select public.mark_order_paid('%s', 'x', 'eft', 10000, current_date - 30)$$, pg_temp.oid('member')), 'INVALID_INPUT');
select tests.expect_error(format($$select public.mark_order_paid('%s', 'x', 'eft', 10000, null, %L)$$, pg_temp.oid('member'), repeat('n', 501)), 'INVALID_INPUT');
select lives_ok(format($$select public.mark_order_paid('%s', 'REF-9', 'cash', 9000, current_date - 1, 'Part payment, balance waived')$$, pg_temp.oid('member')), 'shop_marks_paid_with_override_note');
select is((select payment_method || '/' || payment_amount_cents || '/' || payment_ref || '/' || payment_note from public.orders where id = pg_temp.oid('member')),
  'cash/9000/REF-9/Part payment, balance waived', 'payment_details_recorded');
select is((select payment_date from public.orders where id = pg_temp.oid('member')),
  (now() at time zone (select timezone from public.club_settings))::date - 1, 'payment_date_recorded');
select tests.expect_error(format($$select public.mark_order_paid('%s', 'x')$$, pg_temp.oid('member')), 'INVALID_TRANSITION');
-- Proof can no longer be added once paid.
select tests.authenticate_as_persona('player');
select tests.expect_error(format($$select public.request_payment_proof_upload('%s', null, 'image/png', 1000)$$, pg_temp.oid('member')), 'INVALID_TRANSITION');
select tests.clear_authentication();

-- Old two-argument call: EFT, full total, today.
select tests.authenticate_as_persona('shop');
select lives_ok(format($$select public.mark_order_paid('%s', 'EFT-1')$$, pg_temp.oid('guest')), 'two_argument_call_still_works');
select is((select payment_method || '/' || payment_amount_cents || '/' || payment_date::text from public.orders where id = pg_temp.oid('guest')),
  'eft/10000/' || (now() at time zone (select timezone from public.club_settings))::date, 'defaults_are_eft_total_today');
select lives_ok(format($$select public.mark_order_paid('%s', null, 'card', 20000)$$, pg_temp.oid('member2')), 'exact_amount_needs_no_note');
select tests.clear_authentication();
select is((select payment_note from public.orders where id = pg_temp.oid('member2')), null, 'no_note_when_amount_matches');

-- ══ Receipt ════════════════════════════════════════════════════════════════════════════════════════
select is((select payload ->> 'to' from private.outbox where dedupe_key = 'order_receipt:' || pg_temp.oid('guest')), 'gary@example.com', 'guest_receipt_to_order_email');
select ok((select payload ->> 'text' from private.outbox where dedupe_key = 'order_receipt:' || pg_temp.oid('guest'))
  like '%Amount received: R100,00%' or (select payload ->> 'text' from private.outbox where dedupe_key = 'order_receipt:' || pg_temp.oid('guest')) like '%Amount received: R100.00%', 'receipt_has_amount');
select ok((select payload ->> 'text' from private.outbox where dedupe_key = 'order_receipt:' || pg_temp.oid('guest')) like '%Payment reference: EFT-1%', 'receipt_has_bank_reference');
select ok((select payload ->> 'text' from private.outbox where dedupe_key = 'order_receipt:' || pg_temp.oid('guest')) like '%Payment method: EFT%', 'receipt_has_method');
select ok((select payload ->> 'text' from private.outbox where dedupe_key = 'order_receipt:' || pg_temp.oid('guest')) like '%Date received: %', 'receipt_has_date');
select ok((select payload ->> 'text' from private.outbox where dedupe_key = 'order_receipt:' || pg_temp.oid('guest')) like '%order confirmation email%', 'guest_receipt_points_to_confirmation_link');
select ok((select payload ->> 'text' from private.outbox where dedupe_key = 'order_receipt:' || pg_temp.oid('member'))
  like '%https://club.test/club/shop/order/' || pg_temp.oid('member') || '%', 'member_receipt_links_order_page');
select is((select count(*) from private.outbox where kind = 'order_receipt'), 3::bigint, 'one_receipt_per_paid_order');
select is((select count(*) from public.notifications where type = 'order_paid' and user_id = tests.user_id('player')), 2::bigint, 'member_gets_in_app_payment_notice');
select is((select count(*) from private.outbox where kind = 'notification:order_paid'), 0::bigint, 'payment_notice_not_emailed_twice');
select is((select count(*) from private.outbox where kind = 'order_paid'), 0::bigint, 'no_generic_guest_paid_email');

-- ══ Suspended club ═════════════════════════════════════════════════════════════════════════════════
update public.club_entitlements set billing_status = 'suspended';
select tests.authenticate_as_anon();
select tests.expect_error(format($$select public.request_payment_proof_upload('%s', %L, 'image/png', 1000)$$, pg_temp.oid('guest2'), pg_temp.tok('guest2')), 'CLUB_SUSPENDED');
select tests.expect_error(format($$select public.attach_payment_proof('%s', %L, 'x/y.png')$$, pg_temp.oid('guest2'), pg_temp.tok('guest2')), 'CLUB_SUSPENDED');
select tests.clear_authentication();

select * from finish();
rollback;
