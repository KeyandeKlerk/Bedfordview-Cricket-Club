begin;
select plan(14);

select tests.make_persona('shop');
select tests.make_persona('coach');
select tests.make_persona('player');

-- Six players with linked accounts, each in a different membership state.
create temp table mp (k text primary key, player_id uuid, user_id uuid);
grant select on mp to authenticated;
insert into mp
select k, gen_random_uuid(), tests.create_user('mem_' || k)
  from unnest(array['soon30', 'soon7', 'later', 'none', 'lapsed', 'unpaid', 'renewing']) k;
insert into public.players (id, user_id, first_name, last_name)
select player_id, user_id, initcap(k), 'Member' from mp;
create function pg_temp.pid(k text) returns uuid language sql stable as $$ select player_id from mp where mp.k = pid.k $$;
create function pg_temp.uid(k text) returns uuid language sql stable as $$ select user_id from mp where mp.k = uid.k $$;
grant execute on all functions in schema pg_temp to authenticated;

insert into public.memberships (player_id, tier, status, valid_from, valid_until) values
  (pg_temp.pid('soon30'), 'senior', 'active', now() - interval '345 days', now() + interval '20 days'),
  (pg_temp.pid('soon7'), 'senior', 'active', now() - interval '360 days', now() + interval '5 days'),
  (pg_temp.pid('later'), 'senior', 'active', now() - interval '300 days', now() + interval '65 days'),
  (pg_temp.pid('lapsed'), 'senior', 'active', now() - interval '366 days', now() - interval '1 hour'),
  (pg_temp.pid('renewing'), 'senior', 'active', now() - interval '350 days', now() + interval '15 days');
insert into public.orders (id, reference, user_id, player_id, customer_name, customer_email, amount_total_cents, created_at)
values ('00000000-0000-0000-0000-0000000000a1', 'TST-2026-00001', pg_temp.uid('unpaid'), pg_temp.pid('unpaid'), 'Unpaid', 'u@x.test', 120000, now() - interval '3 days'),
       ('00000000-0000-0000-0000-0000000000a2', 'TST-2026-00002', pg_temp.uid('renewing'), pg_temp.pid('renewing'), 'Renewing', 'r@x.test', 120000, now());
insert into public.memberships (player_id, order_id, tier, status) values
  (pg_temp.pid('unpaid'), '00000000-0000-0000-0000-0000000000a1', 'senior', 'pending'),
  (pg_temp.pid('renewing'), '00000000-0000-0000-0000-0000000000a2', 'senior', 'pending');

-- Reminders: 30-day stage, 7-day stage, nothing outside 30 days, nothing once a renewal is ordered.
select is(private.send_membership_reminders(), 2, 'reminders_sent_for_due_memberships');
select is((select data ->> 'stage' from public.notifications where user_id = pg_temp.uid('soon30') and type = 'membership_expiring'),
  '30', 'stage_30');
select is((select data ->> 'stage' from public.notifications where user_id = pg_temp.uid('soon7') and type = 'membership_expiring'),
  '7', 'stage_7');
select is((select count(*) from public.notifications where user_id in (pg_temp.uid('later'), pg_temp.uid('renewing'))),
  0::bigint, 'no_reminder_outside_window_or_when_renewing');
select ok((select body from public.notifications where user_id = pg_temp.uid('soon7')) like '%ends in 5 days%', 'reminder_says_days_left');
select private.send_membership_reminders();
select is((select count(*) from public.notifications where type = 'membership_expiring'), 2::bigint, 'reminders_idempotent');

-- Expiry: status flips and the member is told.
select private.expire_memberships();
select is((select status from public.memberships where player_id = pg_temp.pid('lapsed')), 'expired', 'expired_status');
select is((select count(*) from public.notifications where user_id = pg_temp.uid('lapsed') and type = 'membership_expired'),
  1::bigint, 'expiry_notified');

-- Outstanding fees: shop staff only.
select tests.authenticate_as_persona('shop');
create temp table fees as select * from public.list_outstanding_fees();
select tests.clear_authentication();
select is((select status from fees where player_id = pg_temp.pid('unpaid')), 'unpaid', 'fees_unpaid');
select is((select amount_cents from fees where player_id = pg_temp.pid('unpaid')), 120000, 'fees_unpaid_amount');
select is((select status from fees where player_id = pg_temp.pid('lapsed')), 'expired', 'fees_expired');
select is((select array_agg(status order by status) from fees where player_id in (pg_temp.pid('none'), pg_temp.pid('soon30'), pg_temp.pid('later'))),
  array['expiring', 'none'], 'fees_none_and_expiring_not_later');
select tests.authenticate_as_persona('coach');
select tests.expect_error($$select * from public.list_outstanding_fees()$$, 'FORBIDDEN');
select tests.authenticate_as_persona('player');
select tests.expect_error($$select * from public.list_outstanding_fees()$$, 'FORBIDDEN');
select tests.clear_authentication();

select * from finish();
rollback;
