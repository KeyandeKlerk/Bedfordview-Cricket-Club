begin;
select plan(38);

select tests.make_persona('player');
select tests.make_persona('shop');
select tests.make_persona('admin');

create temp table t (k text primary key, v text);
grant select, insert, update on t to anon, authenticated;
create function pg_temp.tv(k text) returns text language sql stable as $$ select v from t where k = tv.k $$;
grant execute on all functions in schema pg_temp to anon, authenticated;
insert into public.products (name, category, price_cents) values ('Mail cap', 'kit', 5000);

-- Email links mirror notificationLink() in lib/notifications.ts.
select is(private.notification_path('availability_reminder', '{"window_id":"w1"}'), '/availability/w1', 'path_availability');
select is(private.notification_path('selection_removed', '{"match_id":"m1"}'), '/selection/m1', 'path_selection');
select is(private.notification_path('match_completed', '{"match_id":"m1"}'), '/matches/m1', 'path_match');
select is(private.notification_path('order_paid', '{"order_id":"o1"}'), '/club/shop/order/o1', 'path_order');
select is(private.notification_path('claim_reviewed', '{}'), '/dashboard', 'path_claim');
select is(private.notification_path('membership_expired', '{"player_id":"p1"}'), '/club/membership?for=p1', 'path_membership');
select is(private.notification_path('availability_window', '{}'), '/notifications', 'path_fallback');

-- Off until configured: nothing is queued.
select ok(private.email_config_active() is null, 'email_off_by_default');
select is(private.enqueue_email('a@b.co', 's', 't', 'test'), null, 'enqueue_noop_when_off');
select private.notify(tests.user_id('player'), 'test', 'Before config', '', '{}', 'before:1');
select is((select count(*) from private.outbox), 0::bigint, 'no_outbox_rows_when_off');

-- Operator configuration (postgres only).
select tests.expect_error($$select private.configure_email('smtp', 'a@b.co', 'k', 'https://x.test')$$, 'INVALID_INPUT');
select tests.expect_error($$select private.configure_email('resend', 'not an address', 'k', 'https://x.test')$$, 'INVALID_INPUT');
select tests.expect_error($$select private.configure_email('resend', 'a@b.co', 'k', 'https://x.test/')$$, 'INVALID_INPUT');
select is((select has_function_privilege('service_role', 'private.configure_email(text,text,text,text,text)', 'execute')),
  false, 'configure_email_not_for_service_role');
select private.configure_email('resend', 'Test CC <noreply@club.test>', 're_test_key', 'https://club.test');
select is((private.email_config_active()).provider, 'resend', 'email_on_after_configure');
select is((select decrypted_secret from vault.decrypted_secrets where name = 'email_api_key'), 're_test_key', 'key_in_vault');
select is(private.email_address_of('Test CC <noreply@club.test>'), 'noreply@club.test', 'from_address_parsed');

-- Notifications are emailed (once per notification), with a link to the right page.
select private.notify(tests.user_id('player'), 'availability_window', 'Availability requested', 'Please respond.',
  '{"window_id":"11111111-1111-1111-1111-111111111111"}', 'aw:1');
select private.notify(tests.user_id('player'), 'availability_window', 'Availability requested', 'Please respond.',
  '{"window_id":"11111111-1111-1111-1111-111111111111"}', 'aw:1');
select is((select count(*) from private.outbox where kind = 'notification:availability_window'), 1::bigint,
  'notification_emailed_once');
select is((select payload ->> 'to' from private.outbox where kind = 'notification:availability_window'),
  tests.user_email(tests.user_id('player')), 'notification_email_to_user');
select ok((select payload ->> 'text' from private.outbox where kind = 'notification:availability_window')
  like '%https://club.test/availability/11111111-1111-1111-1111-111111111111%', 'notification_email_links_page');

-- A user can turn notification emails off.
select tests.authenticate_as_persona('player');
select lives_ok($$select public.set_email_notifications(false)$$, 'set_email_notifications_ok');
select tests.clear_authentication();
select private.notify(tests.user_id('player'), 'selection_announced', 'Selected', '', '{}', 'sel:1');
select is((select count(*) from private.outbox where kind = 'notification:selection_announced'), 0::bigint,
  'opted_out_user_not_emailed');
select tests.authenticate_as_anon();
select throws_ok($$select public.set_email_notifications(true)$$, '42501', null, 'anon_cannot_set_email_notifications');
select tests.clear_authentication();

-- Guest order confirmation: EFT reference and the private order link (token kept only until sent).
select tests.set_client_ip('10.9.0.1');
select tests.authenticate_as_anon();
insert into t select 'guest', public.create_order(
  jsonb_build_array(jsonb_build_object('product_id', (select id from public.products where name = 'Mail cap'), 'qty', 2)),
  '{"name":"Gina Guest","email":"Gina@Example.com"}'::jsonb)::text;
select tests.clear_authentication();
select ok((select payload ->> 'text' from private.outbox where kind = 'order_confirmation')
  like '%https://club.test/order?token=' || (pg_temp.tv('guest')::jsonb ->> 'guest_access_token') || '%',
  'guest_confirmation_has_order_link');
select is((select payload ->> 'to' from private.outbox where kind = 'order_confirmation'), 'gina@example.com',
  'confirmation_to_customer');
select ok((select payload ->> 'subject' from private.outbox where kind = 'order_confirmation')
  = 'Order ' || (pg_temp.tv('guest')::jsonb ->> 'reference') || ' received', 'confirmation_subject_has_reference');

-- Guest status changes are emailed (guests get no in-app notification).
select tests.authenticate_as_persona('shop');
select public.cancel_order((pg_temp.tv('guest')::jsonb ->> 'order_id')::uuid, 'Out of stock');
select tests.clear_authentication();
select is((select count(*) from private.outbox where kind = 'order_cancelled' and payload ->> 'to' = 'gina@example.com'),
  1::bigint, 'guest_cancellation_emailed');

-- Dispatch: Resend gets one batch for everything due.
select is(private.dispatch_outbox(), 3, 'dispatch_sends_due_rows');
select is((select count(distinct request_id) from private.outbox where request_id is not null), 1::bigint,
  'resend_rows_share_one_batch_request');

-- Success: sent, and the guest token is scrubbed.
insert into net._http_response (id, status_code, content) select distinct request_id, 200, '{"data":[]}'
  from private.outbox where request_id is not null;
select private.dispatch_outbox();
select is((select count(*) from private.outbox where sent_at is not null), 3::bigint, 'reconciled_as_sent');
select ok((select payload ->> 'text' from private.outbox where kind = 'order_confirmation')
  not like '%' || (pg_temp.tv('guest')::jsonb ->> 'guest_access_token') || '%', 'token_scrubbed_after_send');

-- Failure: retried on its own with backoff; dead-lettered after 8 attempts.
select private.enqueue_email('bad@club.test', 'Hello', 'Body', 'test', 'fail:1');
select private.dispatch_outbox();
insert into net._http_response (id, status_code, content)
  select request_id, 422, '{"message":"invalid"}' from private.outbox where dedupe_key = 'fail:1';
select private.dispatch_outbox();
select ok((select attempts = 1 and solo and request_id is null and next_attempt_at > now() and last_error like 'HTTP 422%'
             from private.outbox where dedupe_key = 'fail:1'), 'failure_backs_off_solo');
update private.outbox set attempts = 7, next_attempt_at = now() where dedupe_key = 'fail:1';
select private.dispatch_outbox();
insert into net._http_response (id, status_code, content)
  select request_id, 500, 'boom' from private.outbox where dedupe_key = 'fail:1';
select private.dispatch_outbox();
select ok((select dead_at is not null from private.outbox where dedupe_key = 'fail:1'), 'dead_letter_after_8_attempts');

-- Admin view and retry.
insert into t select 'failed_id', id::text from private.outbox where dedupe_key = 'fail:1';
select tests.authenticate_as_persona('player');
select tests.expect_error($$select * from public.list_email_failures()$$, 'FORBIDDEN');
select tests.authenticate_as_persona('admin');
select is((select count(*) from public.list_email_failures() where to_email = 'bad@club.test'), 1::bigint,
  'admin_lists_failures');
select is((public.email_delivery_status() ->> 'enabled')::boolean, true, 'admin_delivery_status');
select lives_ok(format('select public.retry_email(%L)', pg_temp.tv('failed_id')),
  'admin_retries_failed_email');
select tests.clear_authentication();
select ok((select dead_at is null and attempts = 0 from private.outbox where dedupe_key = 'fail:1'), 'retry_requeues');

select * from finish();
rollback;
