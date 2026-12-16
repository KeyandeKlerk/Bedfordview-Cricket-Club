-- Memberships apart from the shop (roadmap 1.2): a product's category decides its module.
begin;
select plan(24);

select is((select features -> 'memberships' from public.club_entitlements), (select features -> 'shop' from public.club_entitlements),
  'existing_clients_start_with_memberships_as_their_shop');
select ok('memberships' = any (private.known_features()), 'memberships_is_a_module');

select tests.make_persona('player');
select tests.make_persona('other_player');
select tests.make_persona('coach');
select tests.make_persona('shop');
select tests.make_persona('admin');

insert into public.products (name, category, price_cents) values ('Mod cap', 'kit', 10000);
insert into public.products (name, category, membership_tier, price_cents) values ('Mod senior', 'membership', 'senior', 50000);
create temp table t (k text primary key, v text);
grant select, insert, update on t to anon, authenticated;
create function pg_temp.buy(variadic names text[]) returns text language sql as $$
  select public.create_order(
    (select jsonb_agg(jsonb_build_object('product_id', p.id, 'qty', 1)) from public.products p where p.name = any (names)),
    '{"name":"Pat Player","email":"pat@example.com"}'::jsonb, tests.player_id('player'))::text $$;
create function pg_temp.reprice(n text) returns int language plpgsql as $$
declare c int; begin
  update public.products set price_cents = price_cents + 1 where name = n; get diagnostics c = row_count; return c; end $$;
create function pg_temp.orders() returns int language sql stable security definer as $$ select count(*)::int from public.orders $$;
grant execute on all functions in schema pg_temp to anon, authenticated;

-- An order placed while both are on.
update public.club_entitlements set features = '{"shop":true,"memberships":true}';
select tests.authenticate_as_persona('player');
insert into t values ('before', pg_temp.buy('Mod senior'));

-- ══ Shop only ══════════════════════════════════════════════════════════════════════════════════════
select tests.clear_authentication();
update public.club_entitlements set features = '{"shop":true,"memberships":false}';
insert into t values ('n', pg_temp.orders()::text);
select tests.authenticate_as_persona('player');
select tests.expect_error($$select pg_temp.buy('Mod senior')$$, 'FEATURE_DISABLED');
select tests.expect_error($$select pg_temp.buy('Mod cap', 'Mod senior')$$, 'FEATURE_DISABLED');
select is(pg_temp.orders()::text, (select v from t where k = 'n'), 'a_refused_mixed_order_stores_nothing');
select lives_ok($$select pg_temp.buy('Mod cap')$$, 'kit_sells_without_memberships');
select tests.authenticate_as_persona('shop');
select is(pg_temp.reprice('Mod cap'), 1, 'kit_editable_with_shop_on');
select is(pg_temp.reprice('Mod senior'), 0, 'membership_product_not_editable_with_memberships_off');
select throws_ok($$insert into public.products (name, category, membership_tier, price_cents) values ('X', 'membership', 'x', 1)$$,
  '42501', null, 'membership_product_not_creatable_with_memberships_off');
select throws_ok($$update public.products set category = 'membership', membership_tier = 'x' where name = 'Mod cap'$$,
  '42501', null, 'kit_cannot_become_a_membership_with_memberships_off');
select lives_ok(format($$select public.mark_order_paid(%L, 'EFT-1')$$, (select (v::jsonb ->> 'order_id')::uuid from t where k = 'before')),
  'existing_membership_order_can_be_paid');
select tests.clear_authentication();
select ok(private.has_active_membership(tests.player_id('player')), 'paying_still_activates_the_membership');

-- ══ Memberships only ═══════════════════════════════════════════════════════════════════════════════
update public.club_entitlements set features = '{"shop":false,"memberships":true}';
select tests.authenticate_as_persona('player');
select tests.expect_error($$select pg_temp.buy('Mod cap')$$, 'FEATURE_DISABLED');
select lives_ok($$select pg_temp.buy('Mod senior')$$, 'memberships_sell_without_the_shop');
select tests.authenticate_as_persona('shop');
select is(pg_temp.reprice('Mod senior'), 1, 'membership_product_editable_without_the_shop');
select is(pg_temp.reprice('Mod cap'), 0, 'kit_not_editable_with_shop_off');
select tests.authenticate_as_persona('admin');
delete from public.products where name = 'Mod cap';
select is((select count(*)::int from public.products where name = 'Mod cap'), 1, 'kit_not_deletable_with_shop_off');
select tests.clear_authentication();

-- ══ Neither ════════════════════════════════════════════════════════════════════════════════════════
update public.club_entitlements set features = '{}';
select tests.authenticate_as_persona('player');
select tests.expect_error($$select pg_temp.buy('Mod senior')$$, 'FEATURE_DISABLED');
select tests.clear_authentication();

-- ══ Reminders and the expiry notice follow memberships, not the shop ═══════════════════════════════
update public.memberships set valid_until = now() + interval '5 days' where player_id = tests.player_id('player') and status = 'active';
delete from public.memberships where player_id = tests.player_id('player') and status = 'pending';
insert into public.memberships (player_id, user_id, tier, status, valid_from, valid_until)
values (tests.player_id('other_player'), tests.user_id('other_player'), 'senior', 'active', now() - interval '366 days', now() - interval '1 day');
update public.club_entitlements set features = '{"shop":true,"memberships":false}';
select is(private.send_membership_reminders(), 0, 'no_reminder_with_memberships_off');
select private.expire_memberships();
select is((select count(*)::int from public.notifications where type = 'membership_expired'), 0, 'no_expiry_notice_with_memberships_off');
update public.memberships set status = 'active' where player_id = tests.player_id('other_player');
update public.club_entitlements set features = '{"shop":false,"memberships":true}';
select is(private.send_membership_reminders(), 1, 'reminder_without_the_shop');
select private.expire_memberships();
select is((select body from public.notifications where type = 'membership_expired' and user_id = tests.user_id('other_player')) like '%has ended. Renew it online.', true, 'expiry_notice_does_not_mention_a_shop');

-- ══ "Membership required for selection" goes quiet ═════════════════════════════════════════════════
update public.club_settings set require_membership_for_selection = true;
update public.club_entitlements set features = '{"matches":true,"scoring":true,"memberships":true,"team_management":true}';
insert into t values ('match', tests.seed_upcoming_match()::text);
select tests.authenticate_as_persona('coach');
select tests.expect_error(format($$select public.save_selection(%L, jsonb_build_array(jsonb_build_object('player_id', %L::uuid)))$$,
  (select v from t where k = 'match'), tests.player_id('other_player')), 'MEMBERSHIP_REQUIRED');
select tests.clear_authentication();
update public.club_entitlements set features = '{"matches":true,"scoring":true,"shop":true,"memberships":false,"team_management":true}';
select tests.authenticate_as_persona('coach');
select lives_ok(format($$select public.save_selection(%L, jsonb_build_array(jsonb_build_object('player_id', %L::uuid)))$$,
  (select v from t where k = 'match'), tests.player_id('other_player')), 'selection_ignores_the_rule_with_memberships_off');

select * from finish();
rollback;
