begin;
select plan(8);

select tests.create_user('boot_user2');
select tests.make_persona('admin');
select tests.make_persona('coach');
select tests.authenticate_as_service_role();
select lives_ok(
  format($$select private.bootstrap_club('{"address":"1 Main Rd","social_links":{"facebook":"https://fb.example/x"}}'::jsonb, %L)$$, tests.user_id('boot_user2')),
  'bootstrap_accepts_contact_fields');
select tests.clear_authentication();

select tests.authenticate_as_anon();
select is((select address from public.club_settings), '1 Main Rd', 'anon_reads_address');
select is((select social_links ->> 'facebook' from public.club_settings), 'https://fb.example/x', 'anon_reads_social_links');
select tests.clear_authentication();

select tests.authenticate_as_persona('admin');
select lives_ok($$update public.club_settings set address = '2 Side St', social_links = '{"instagram":"https://ig.example/y","website":"https://club.example"}'$$,
  'admin_can_update_contact_fields');
select throws_ok($$update public.club_settings set social_links = '{"facebook":"http://insecure.example"}'$$, '23514', null, 'non_https_url_rejected');
select throws_ok($$update public.club_settings set social_links = '{"myspace":"https://x.example"}'$$, '23514', null, 'unknown_social_key_rejected');
select tests.clear_authentication();

select tests.authenticate_as_persona('coach');
update public.club_settings set address = 'Hacked';
select tests.clear_authentication();
select is((select address from public.club_settings), '2 Side St', 'coach_cannot_update');

select tests.authenticate_as_service_role();
select tests.expect_error(format($$select private.bootstrap_club('{"social_links":{"tiktok":"https://t.example"}}'::jsonb, %L)$$, tests.user_id('boot_user2')), 'INVALID_INPUT');

select * from finish();
rollback;
