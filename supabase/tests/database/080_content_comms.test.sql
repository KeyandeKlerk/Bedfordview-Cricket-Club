begin;
select plan(48);

select tests.make_persona('player');
select tests.make_persona('other_player');
select tests.make_persona('guardian');
select tests.make_persona('shop');
select tests.make_persona('coach');
select tests.make_persona('admin');

-- ── articles ──────────────────────────────────────────────────────────────────────────────────────
insert into public.articles (slug, title, content_html, category, published_at) values
  ('past-news', 'Past', '<p>x</p>', 'club_news', now() - interval '1 day'),
  ('future-news', 'Future', '<p>x</p>', 'club_news', now() + interval '1 day'),
  ('draft-news', 'Draft', '<p>x</p>', 'general', null);

select tests.authenticate_as_anon();
select is((select count(*) from public.articles), 1::bigint, 'anon_reads_published_only');
select tests.clear_authentication();

select tests.authenticate_as_persona('coach');
select throws_ok($$insert into public.articles (slug, title, content_html, category) values ('coach-x', 'C', 'x', 'general')$$,
  '42501', null, 'coach_cannot_write_articles');
select is((select count(*) from public.articles), 1::bigint, 'coach_reads_published_only');
select tests.clear_authentication();

select tests.authenticate_as_persona('admin');
select is((select count(*) from public.articles), 3::bigint, 'admin_reads_all_articles');
select lives_ok($$insert into public.articles (slug, title, content_html, category) values ('admin-post', 'A', '<p>y</p>', 'announcement')$$,
  'admin_can_write_articles');
select is((select author_id from public.articles where slug = 'admin-post'), tests.user_id('admin'), 'author_defaults_to_caller');
select throws_ok($$insert into public.articles (slug, title, content_html, category) values ('Bad Slug', 'A', 'x', 'general')$$,
  '23514', null, 'slug_must_be_kebab');
select throws_ok($$insert into public.articles (slug, title, content_html, category) values ('big', 'A', repeat('x', 200001), 'general')$$,
  '23514', null, 'content_length_capped');
select tests.clear_authentication();

-- ── notifications ─────────────────────────────────────────────────────────────────────────────────
select private.notify(tests.user_id('player'), 'test', 'Hello', 'Body', '{}'::jsonb, 'k:player:1');
select private.notify(tests.user_id('other_player'), 'test', 'Hello', 'Body', '{}'::jsonb, 'k:other:1');
select private.notify(null, 'test', 'Nobody', 'Body', '{}'::jsonb, 'k:null:1');

select is((select count(*) from public.notifications where idempotency_key like 'k:%'), 2::bigint, 'notify_skips_null_user');
select private.notify(tests.user_id('player'), 'test', 'Hello again', 'Body', '{}'::jsonb, 'k:player:1');
select is((select count(*) from public.notifications where idempotency_key = 'k:player:1'), 1::bigint, 'notify_is_idempotent');
select is((select title from public.notifications where idempotency_key = 'k:player:1'), 'Hello', 'notify_duplicate_keeps_first');

-- notify_player: adult notifies self; junior notifies guardian (junior has no user)
select private.notify_player(tests.player_id('player'), 'np', 'T', 'B', '{}'::jsonb, 'np:adult');
select private.notify_player(tests.player_id('junior'), 'np', 'T', 'B', '{}'::jsonb, 'np:junior');
select private.notify_player(tests.player_id('junior'), 'np', 'T', 'B', '{}'::jsonb, 'np:junior');
select is((select user_id from public.notifications where idempotency_key = 'np:adult:' || tests.user_id('player')),
  tests.user_id('player'), 'notify_player_notifies_player_user');
select is((select count(*) from public.notifications where idempotency_key = 'np:junior:' || tests.user_id('guardian')),
  1::bigint, 'notify_player_notifies_guardian_once');

select tests.authenticate_as_persona('player');
select is((select count(*) from public.notifications where user_id <> tests.user_id('player')), 0::bigint,
  'user_reads_only_own_notifications');
select throws_ok($$update public.notifications set body = 'hacked'$$, '42501', null, 'user_cannot_update_notification_body');
select throws_ok($$update public.notifications set read_at = now()$$, '42501', null, 'user_cannot_update_read_at_directly');
select throws_ok($$insert into public.notifications (user_id, type, title, body, idempotency_key)
  values (tests.user_id('player'), 't', 't', 'b', 'forge')$$, '42501', null, 'user_cannot_insert_notifications');
select throws_ok($$delete from public.notifications$$, '42501', null, 'user_cannot_delete_notifications');
select tests.clear_authentication();

-- mark read, also while suspended; other users' ids are ignored
update public.club_entitlements set billing_status = 'suspended';
select tests.authenticate_as_persona('player');
select is(public.mark_notifications_read(array(select id from public.notifications)), 2,
  'mark_read_works_when_suspended');
select tests.clear_authentication();
select is((select count(*) from public.notifications where user_id = tests.user_id('other_player') and read_at is not null),
  0::bigint, 'mark_read_ignores_other_users_rows');
update public.club_entitlements set billing_status = 'active';
select tests.authenticate_as_anon();
select throws_ok($$select public.mark_notifications_read(array[gen_random_uuid()])$$, '42501', null, 'anon_cannot_mark_read');
select tests.clear_authentication();
select ok(exists (select 1 from pg_indexes where tablename = 'notifications' and indexdef ilike '%(user_id, created_at desc)%'),
  'notifications_listing_index');

-- ── enquiries ─────────────────────────────────────────────────────────────────────────────────────
select tests.authenticate_as_anon();
select tests.set_client_ip('10.9.0.1');
select ok(public.submit_enquiry('Ann', 'ann@example.com', '0123456789', 'Hi', 'Hello there') is not null, 'submit_enquiry_returns_id');
select tests.expect_error($$select public.submit_enquiry('Ann', 'not-an-email', null, 's', 'm')$$, 'INVALID_INPUT');
select tests.expect_error($$select public.submit_enquiry('Ann', 'ann@example.com', null, 's', repeat('x', 5001))$$, 'INVALID_INPUT');
select public.submit_enquiry('Ann', 'ann@example.com', null, 's', 'two');
select public.submit_enquiry('Ann', 'ann@example.com', null, 's', 'three');
select public.submit_enquiry('Ann', 'ann@example.com', null, 's', 'four');
select public.submit_enquiry('Ann', 'ann@example.com', null, 's', 'five');
select tests.expect_error($$select public.submit_enquiry('Ann', 'ann@example.com', null, 's', 'six')$$, 'RATE_LIMITED');
select throws_ok($$select * from public.enquiries$$, '42501', null, 'anon_cannot_read_enquiries');
select tests.clear_authentication();

select tests.authenticate_as_persona('coach');
select is((select count(*) from public.enquiries), 0::bigint, 'coach_cannot_read_enquiries');
select tests.clear_authentication();

select tests.authenticate_as_persona('admin');
select is((select count(*) from public.enquiries), 5::bigint, 'admin_reads_enquiries');
update public.enquiries set status = 'handled', handled_by = tests.user_id('other_player') where message = 'two';
select is((select handled_by from public.enquiries where message = 'two'), tests.user_id('admin'), 'handled_by_forced_to_caller');
select throws_ok($$update public.enquiries set message = 'edited'$$, '42501', null, 'admin_cannot_edit_enquiry_message');
select tests.clear_authentication();

-- ── rate limit key precedence ─────────────────────────────────────────────────────────────────────
select set_config('request.headers', '{"cf-connecting-ip":"1.1.1.1","x-client-ip":"2.2.2.2"}', true);
select lives_ok($$select private.check_rate_limit('prec', 1, '1 hour')$$, 'rate_key_cf_first_call');
select set_config('request.headers', '{"cf-connecting-ip":"1.1.1.1","x-client-ip":"3.3.3.3"}', true);
select tests.expect_error($$select private.check_rate_limit('prec', 1, '1 hour')$$, 'RATE_LIMITED');
select set_config('request.headers', '{"x-real-ip":"4.4.4.4","x-client-ip":"2.2.2.2"}', true);
select lives_ok($$select private.check_rate_limit('prec', 1, '1 hour')$$, 'rate_key_x_real_ip_beats_x_client_ip');
select ok((select count(*) = 1 from private.rate_limits where key = 'prec:4.4.4.4'), 'rate_key_uses_real_ip_value');
-- Final review (Important 3): a signed-in caller is keyed on its user id, whatever IP it presents.
-- (check_rate_limit is not executable by API roles, so the JWT subject is set directly as the test superuser.)
select set_config('request.jwt.claim.sub', tests.user_id('player')::text, true),
       set_config('request.jwt.claims', jsonb_build_object('sub', tests.user_id('player'), 'role', 'authenticated')::text, true),
       set_config('request.headers', '{"cf-connecting-ip":"5.5.5.5"}', true);
select lives_ok($$select private.check_rate_limit('uid', 1, '1 hour')$$, 'rate_key_user_first_call');
select set_config('request.headers', '{"cf-connecting-ip":"6.6.6.6"}', true);
select tests.expect_error($$select private.check_rate_limit('uid', 1, '1 hour')$$, 'RATE_LIMITED');
select ok((select count(*) = 1 from private.rate_limits where key = 'uid:u:' || tests.user_id('player')),
  'rate_key_uses_user_id');
-- An anonymous caller on the same IP is not charged to that user's budget.
select set_config('request.jwt.claim.sub', '', true),
       set_config('request.jwt.claims', '{"role":"anon"}', true);
select lives_ok($$select private.check_rate_limit('uid', 1, '1 hour')$$, 'rate_key_anon_keyed_on_ip');
select ok((select count(*) = 1 from private.rate_limits where key = 'uid:6.6.6.6'), 'rate_key_anon_uses_ip_value');

select ok(exists (select 1 from cron.job where jobname = 'rate-limit-cleanup' and schedule = '15 * * * *'
  and command like '%app.source%'), 'rate_limit_cleanup_cron');

-- ── storage ───────────────────────────────────────────────────────────────────────────────────────
select is((select jsonb_object_agg(id, jsonb_build_array(file_size_limit, allowed_mime_types)) from storage.buckets
  where id in ('club-assets', 'news-images', 'product-images')),
  jsonb_build_object(
    'club-assets', jsonb_build_array(2097152, jsonb_build_array('image/png', 'image/jpeg', 'image/webp', 'image/svg+xml')),
    'news-images', jsonb_build_array(5242880, jsonb_build_array('image/png', 'image/jpeg', 'image/webp')),
    'product-images', jsonb_build_array(5242880, jsonb_build_array('image/png', 'image/jpeg', 'image/webp'))),
  'bucket_limits');

select tests.authenticate_as_persona('shop');
select lives_ok($$insert into storage.objects (bucket_id, name) values ('product-images', 'a.png')$$, 'shop_uploads_product_image');
select throws_ok($$insert into storage.objects (bucket_id, name) values ('news-images', 'a.png')$$, '42501', null, 'shop_cannot_upload_news_image');
select tests.clear_authentication();

select tests.authenticate_as_persona('admin');
select lives_ok($$insert into storage.objects (bucket_id, name) values ('news-images', 'b.png')$$, 'admin_uploads_news_image');
select tests.clear_authentication();

select tests.authenticate_as_anon();
select is((select count(*) from storage.objects where bucket_id = 'news-images'), 1::bigint, 'anon_reads_bucket_objects');
select throws_ok($$insert into storage.objects (bucket_id, name) values ('news-images', 'c.png')$$, '42501', null, 'anon_cannot_upload');
select tests.clear_authentication();

-- ── realtime ──────────────────────────────────────────────────────────────────────────────────────
select is((select array_agg(tablename::text order by tablename) from pg_publication_tables where pubname = 'supabase_realtime'),
  array['ball_events', 'innings', 'matches', 'notifications'], 'realtime_publication_tables');

select * from finish();
rollback;
