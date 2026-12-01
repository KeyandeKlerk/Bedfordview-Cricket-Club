begin;
select plan(58);

select tests.make_persona('player');
select tests.make_persona('other_player');
select tests.make_persona('guardian');
select tests.make_persona('shop');
select tests.make_persona('scorer');
select tests.make_persona('coach');
select tests.make_persona('admin');

create temp table t (k text primary key, v text);
grant select, insert, update on t to anon, authenticated;
insert into public.products (name, category, price_cents, sizes) values
  ('Shirt', 'kit', 15000, array['S','M','L']),
  ('Cap', 'kit', 5000, null),
  ('Retired hoodie', 'kit', 20000, array['M']);
update public.products set is_active = false where name = 'Retired hoodie';
insert into public.products (name, category, membership_tier, price_cents) values
  ('Senior membership', 'membership', 'senior', 120000),
  ('Junior membership', 'membership', 'junior', 60000);
create function pg_temp.p(n text) returns uuid language sql stable as $$ select id from public.products where name = n $$;
create function pg_temp.set_price(n text, c int) returns bigint language sql as $$
  with u as (update public.products set price_cents = c where name = n or n = '*' returning 1) select count(*) from u $$;
create function pg_temp.tv(k text) returns text language sql stable as $$ select v from t where k = tv.k $$;
grant execute on all functions in schema pg_temp to anon, authenticated;

-- direct_insert_paid_order_denied (P1-1 regression)
select tests.authenticate_as_persona('player');
select throws_ok($$insert into public.orders (reference, customer_name, customer_email, status, amount_total_cents)
  values ('CLUB-2026-00001', 'x', 'x@y.zz', 'paid', 0)$$, '42501', null, 'direct_insert_paid_order_denied');
select throws_ok($$insert into public.order_items (order_id, product_id, qty, unit_price_cents)
  values (gen_random_uuid(), pg_temp.p('Cap'), 1, 0)$$, '42501', null, 'direct_insert_order_item_denied');
select throws_ok($$insert into public.memberships (player_id, tier, status) values (tests.player_id('player'), 'senior', 'active')$$,
  '42501', null, 'direct_insert_membership_denied');
select tests.clear_authentication();

-- create_order_computes_total_from_products (client-sent price ignored), anon guest kit order
select tests.set_client_ip('10.0.0.1');
select tests.authenticate_as_anon();
insert into t select 'guest', public.create_order(
  jsonb_build_array(
    jsonb_build_object('product_id', pg_temp.p('Shirt'), 'size', 'M', 'qty', 2, 'unit_price_cents', 1, 'price_cents', 1),
    jsonb_build_object('product_id', pg_temp.p('Cap'), 'qty', 1, 'unit_price_cents', 1)),
  '{"name":"Gary Guest","email":"gary@example.com","phone":"0821234567","shipping_address":"1 Main Rd"}'::jsonb)::text;
select tests.clear_authentication();
select is((select amount_total_cents from public.orders where id = (pg_temp.tv('guest')::jsonb ->> 'order_id')::uuid),
  35000, 'create_order_computes_total_from_products');
select is((select sum(unit_price_cents * qty)::int from public.order_items where order_id = (pg_temp.tv('guest')::jsonb ->> 'order_id')::uuid),
  35000, 'unit_price_snapshotted_from_products');
select is((select status from public.orders where id = (pg_temp.tv('guest')::jsonb ->> 'order_id')::uuid),
  'pending_payment', 'new_order_pending_payment');
select ok(pg_temp.tv('guest')::jsonb ->> 'guest_access_token' is not null, 'anon_gets_guest_token');
select is(length(pg_temp.tv('guest')::jsonb ->> 'guest_access_token'), 43, 'token_is_32_bytes_base64url');
select matches(pg_temp.tv('guest')::jsonb ->> 'reference', '^CLUB-\d{4}-\d{5}$', 'reference_format');

-- token_stored_hashed
select is(length((select guest_token_hash from public.orders where id = (pg_temp.tv('guest')::jsonb ->> 'order_id')::uuid)), 64, 'token_hash_is_sha256_hex');
select isnt((select guest_token_hash from public.orders where id = (pg_temp.tv('guest')::jsonb ->> 'order_id')::uuid),
  pg_temp.tv('guest')::jsonb ->> 'guest_access_token', 'token_stored_hashed');
select is((select guest_token_hash from public.orders where id = (pg_temp.tv('guest')::jsonb ->> 'order_id')::uuid),
  encode(extensions.digest(pg_temp.tv('guest')::jsonb ->> 'guest_access_token', 'sha256'), 'hex'), 'hash_is_sha256_of_token');

-- guest_token_reads_order / wrong_token_not_found
select tests.authenticate_as_anon();
select is((public.get_order_by_token(pg_temp.tv('guest')::jsonb ->> 'guest_access_token') -> 'order' ->> 'amount_total_cents')::int,
  35000, 'guest_token_reads_order');
select is(jsonb_array_length(public.get_order_by_token(pg_temp.tv('guest')::jsonb ->> 'guest_access_token') -> 'items'), 2, 'token_read_includes_items');
select is(public.get_order_by_token(pg_temp.tv('guest')::jsonb ->> 'guest_access_token') -> 'order' ? 'guest_token_hash', false, 'token_read_omits_hash');
select ok((public.get_order_by_token(pg_temp.tv('guest')::jsonb ->> 'guest_access_token') -> 'bank') ? 'account_number', 'token_read_includes_bank_details');
select is(public.get_order_by_token(pg_temp.tv('guest')::jsonb ->> 'guest_access_token') ->> 'currency', 'ZAR', 'token_read_includes_currency');
select is(public.get_order_by_token('AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'), null::jsonb, 'wrong_token_returns_null');
select is(public.get_order_by_token('short'), null::jsonb, 'malformed_token_returns_null');
select is(public.get_order_by_token(null), null::jsonb, 'null_token_returns_null');
select throws_ok($$select * from public.orders$$, '42501', null, 'anon_has_no_direct_order_access');
select tests.clear_authentication();

-- validation
select tests.authenticate_as_anon();
select tests.expect_error(format($$select public.create_order('[{"product_id":"%s","size":"XXL","qty":1}]', '{"name":"A","email":"a@b.co"}')$$, pg_temp.p('Shirt')), 'INVALID_INPUT');
select tests.expect_error(format($$select public.create_order('[{"product_id":"%s","qty":1}]', '{"name":"A","email":"a@b.co"}')$$, pg_temp.p('Shirt')), 'INVALID_INPUT');
select tests.expect_error(format($$select public.create_order('[{"product_id":"%s","size":"M","qty":1}]', '{"name":"A","email":"a@b.co"}')$$, pg_temp.p('Cap')), 'INVALID_INPUT');
select tests.expect_error(format($$select public.create_order('[{"product_id":"%s","qty":21}]', '{"name":"A","email":"a@b.co"}')$$, pg_temp.p('Cap')), 'INVALID_INPUT');
select tests.expect_error(format($$select public.create_order('[{"product_id":"%s","qty":0}]', '{"name":"A","email":"a@b.co"}')$$, pg_temp.p('Cap')), 'INVALID_INPUT');
select tests.expect_error(format($$select public.create_order('[{"product_id":"%s","qty":1}]', '{"name":"A","email":"a@b.co"}')$$, pg_temp.p('Retired hoodie')), 'INVALID_INPUT');
select tests.expect_error('select public.create_order(''[]'', ''{"name":"A","email":"a@b.co"}'')', 'INVALID_INPUT');
select tests.expect_error(format($$select public.create_order('[{"product_id":"%s","qty":1}]', '{"name":"A","email":"not-an-email"}')$$, pg_temp.p('Cap')), 'INVALID_INPUT');
select tests.expect_error(format($$select public.create_order('[{"product_id":"%s","qty":1}]', '{"email":"a@b.co"}')$$, pg_temp.p('Cap')), 'INVALID_INPUT');

-- anon_membership_order_rejected
select tests.expect_error(format($$select public.create_order('[{"product_id":"%s","qty":1}]', '{"name":"A","email":"a@b.co"}', '%s')$$,
  pg_temp.p('Senior membership'), tests.player_id('player')), 'NOT_AUTHENTICATED');
select tests.clear_authentication();

-- signed-in orders: no guest token, user_id set, owner reads via RLS
select tests.authenticate_as_persona('player');
insert into t select 'own_kit', public.create_order(
  format('[{"product_id":"%s","qty":1}]', pg_temp.p('Cap'))::jsonb, '{"name":"Pat","email":"pat@example.com"}'::jsonb)::text;
select is(pg_temp.tv('own_kit')::jsonb -> 'guest_access_token', 'null'::jsonb, 'signed_in_gets_no_guest_token');
select is((select user_id from public.orders where id = (pg_temp.tv('own_kit')::jsonb ->> 'order_id')::uuid), tests.user_id('player'), 'user_id_is_caller');
select is((select count(*) from public.orders), 1::bigint, 'owner_reads_only_own_order');
insert into t select 'own_mem', public.create_order(
  format('[{"product_id":"%s","qty":1}]', pg_temp.p('Senior membership'))::jsonb, '{"name":"Pat","email":"pat@example.com"}'::jsonb, tests.player_id('player'))::text;
select is((select tier || '/' || status from public.memberships where order_id = (pg_temp.tv('own_mem')::jsonb ->> 'order_id')::uuid),
  'senior/pending', 'membership_order_creates_pending_membership');
select tests.expect_error(format($$select public.create_order('[{"product_id":"%s","qty":1}]', '{"name":"A","email":"a@b.co"}', '%s')$$,
  pg_temp.p('Senior membership'), tests.player_id('other_player')), 'FORBIDDEN');
select tests.expect_error(format($$select public.create_order('[{"product_id":"%s","qty":1}]', '{"name":"A","email":"a@b.co"}')$$,
  pg_temp.p('Senior membership')), 'INVALID_INPUT');
select tests.expect_error(format($$select public.create_order('[{"product_id":"%s","qty":1},{"product_id":"%s","qty":1}]', '{"name":"A","email":"a@b.co"}', '%s')$$,
  pg_temp.p('Senior membership'), pg_temp.p('Junior membership'), tests.player_id('player')), 'INVALID_INPUT');
select tests.authenticate_as_persona('other_player');
select is((select count(*) from public.orders), 0::bigint, 'other_user_cannot_read_order');
select tests.clear_authentication();

-- guardian_reads_dependant_order (read through the guardian link, not ownership)
select tests.authenticate_as_persona('guardian');
insert into t select 'junior_mem', public.create_order(
  format('[{"product_id":"%s","qty":1}]', pg_temp.p('Junior membership'))::jsonb, '{"name":"Gina","email":"gina@example.com"}'::jsonb, tests.player_id('junior'))::text;
select tests.clear_authentication();
update public.orders set user_id = null where id = (pg_temp.tv('junior_mem')::jsonb ->> 'order_id')::uuid;
select tests.authenticate_as_persona('guardian');
select is((select count(*) from public.orders), 1::bigint, 'guardian_reads_dependant_order');
select is((select count(*) from public.order_items), 1::bigint, 'guardian_reads_dependant_order_items');
select tests.authenticate_as_persona('player');
select is((select count(*) from public.orders where id = (pg_temp.tv('junior_mem')::jsonb ->> 'order_id')::uuid), 0::bigint, 'player_does_not_read_dependant_order');

-- scorer_cannot_read_orders (P1-2 regression); coach neither; shop and admin can
select tests.authenticate_as_persona('scorer');
select is((select count(*) from public.orders), 0::bigint, 'scorer_cannot_read_orders');
select is((select count(*) from public.order_items), 0::bigint, 'scorer_cannot_read_order_items');
select tests.authenticate_as_persona('coach');
select is((select count(*) from public.orders), 0::bigint, 'coach_cannot_read_orders');
select tests.authenticate_as_persona('shop');
select is((select count(*) from public.orders), 4::bigint, 'shop_reads_all_orders');
select throws_ok($$select guest_token_hash from public.orders$$, '42501', null, 'token_hash_not_readable_by_clients');
select tests.authenticate_as_persona('admin');
select is((select count(*) from public.orders), 4::bigint, 'admin_reads_all_orders');
select tests.clear_authentication();

-- products
select tests.authenticate_as_anon();
select is((select count(*) from public.products), 5 - 1::bigint, 'anon_sees_active_products_only');
select tests.authenticate_as_persona('scorer');
select is(pg_temp.set_price('*', 1), 0::bigint, 'scorer_cannot_update_products');
select tests.authenticate_as_persona('shop');
select is((select count(*) from public.products), 5::bigint, 'shop_sees_all_products');
select is(pg_temp.set_price('Cap', 5500), 1::bigint, 'shop_updates_products');
select tests.clear_authentication();

-- shop_feature_disabled
update public.club_entitlements set features = '{"shop":false}';
select tests.authenticate_as_anon();
select tests.expect_error(format($$select public.create_order('[{"product_id":"%s","qty":1}]', '{"name":"A","email":"a@b.co"}')$$, pg_temp.p('Cap')), 'FEATURE_DISABLED');
select tests.clear_authentication();
update public.club_entitlements set features = '{"shop":true}';

-- rate_limit_create_order: 10 per hour per IP, 11th blocked
select tests.set_client_ip('10.0.0.99');
select tests.authenticate_as_anon();
select public.create_order(format('[{"product_id":"%s","qty":1}]', pg_temp.p('Cap'))::jsonb, '{"name":"A","email":"a@b.co"}'::jsonb)
  from generate_series(1, 10);
select tests.expect_error(format($$select public.create_order('[{"product_id":"%s","qty":1}]', '{"name":"A","email":"a@b.co"}')$$, pg_temp.p('Cap')), 'RATE_LIMITED');
select tests.clear_authentication();

-- failed_token_lookups_count_toward_limit: 30 wrong tokens, the 31st call is blocked
select tests.set_client_ip('10.0.0.77');
select tests.authenticate_as_anon();
select public.get_order_by_token('wrong-' || n) from generate_series(1, 30) n;
select tests.expect_error($$select public.get_order_by_token('wrong-31')$$, 'RATE_LIMITED');
select tests.clear_authentication();

-- players are archived, never deleted: commerce records restrict deletion (23503)
select throws_ok($$delete from public.players where id = tests.player_id('player')$$, '23503', null, 'player_with_order_cannot_be_deleted');
insert into public.memberships (player_id, tier) values (tests.player_id('other_player'), 'senior');
select throws_ok($$delete from public.players where id = tests.player_id('other_player')$$, '23503', null, 'player_with_membership_cannot_be_deleted');

-- reference_width_is_a_minimum: past 99999 the reference grows instead of truncating
create temp table seq_save as select last_value, is_called from public.order_reference_seq;
select setval('public.order_reference_seq', 99999);
select tests.set_client_ip('10.0.0.55');
select tests.authenticate_as_anon();
insert into t select 'big', public.create_order(format('[{"product_id":"%s","qty":1}]', pg_temp.p('Cap'))::jsonb, '{"name":"A","email":"a@b.co"}'::jsonb)::text;
select tests.clear_authentication();
select matches(pg_temp.tv('big')::jsonb ->> 'reference', '^CLUB-\d{4}-100000$', 'reference_not_truncated_past_99999');
select setval('public.order_reference_seq', (select last_value from seq_save), (select is_called from seq_save));

select * from finish();
rollback;
