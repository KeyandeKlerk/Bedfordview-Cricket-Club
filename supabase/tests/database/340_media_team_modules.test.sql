-- News & gallery (media) and team management as modules (roadmap 1.3).
begin;
select plan(34);

select is((select features @> '{"team_management":true,"media":true}' from public.club_entitlements), true, 'existing_clients_keep_both');
select ok(private.known_features() @> array['team_management', 'media'], 'both_are_modules');

select tests.make_persona('player');
select tests.make_persona('coach');
select tests.make_persona('scorer');
select tests.make_persona('admin');
create temp table t (k text primary key, v text);
grant select, insert, update on t to anon, authenticated;
create function pg_temp.tv(k text) returns uuid language sql stable as $$ select v::uuid from t where t.k = tv.k $$;
create function pg_temp.changed(q text) returns int language plpgsql as $$
declare c int; begin execute q; get diagnostics c = row_count; return c; end $$;
create function pg_temp.pick() returns text language sql stable as $$
  select format('select public.save_selection(%L, jsonb_build_array(jsonb_build_object(''player_id'', %L::uuid)))', pg_temp.tv('match'), tests.player_id('player')) $$;
grant execute on all functions in schema pg_temp to anon, authenticated;

-- ══ While both are on ══════════════════════════════════════════════════════════════════════════════
insert into t values ('match', tests.seed_upcoming_match()::text);
insert into t select 'window', gen_random_uuid()::text;
insert into public.availability_windows (id, season_id, title, starts_on, ends_on, deadline)
select pg_temp.tv('window'), m.season_id, 'Round 1', current_date + 1, current_date + 9, now() + interval '20 hours' from public.matches m where m.id = pg_temp.tv('match');
update public.matches set availability_window_id = pg_temp.tv('window') where id = pg_temp.tv('match');
delete from public.notifications;
select tests.authenticate_as_persona('coach');
select lives_ok(pg_temp.pick(), 'coach_selects_with_the_module_on');
select public.announce_selection(pg_temp.tv('match'));
insert into t select 'album', public.save_gallery_album(null, 'Opener', null, null, null, true)::text;
insert into t select 'photo', gen_random_uuid()::text;
select tests.clear_authentication();
insert into storage.objects (bucket_id, name, metadata) values
  ('gallery', pg_temp.tv('album') || '/' || pg_temp.tv('photo') || '.jpg', '{"mimetype":"image/jpeg","size":1000}'),
  ('gallery', pg_temp.tv('album') || '/' || pg_temp.tv('photo') || '-thumb.jpg', '{"mimetype":"image/jpeg","size":100}');
select tests.authenticate_as_persona('coach');
select public.add_gallery_photo(pg_temp.tv('photo'), pg_temp.tv('album'), 'A catch', null, 100, 100);
select public.set_gallery_photos_published(array[pg_temp.tv('photo')], true);
select tests.authenticate_as_persona('admin');
insert into public.articles (title, slug, content_html, category) values ('Hello', 'hello-340', '<p>x</p>', 'match_report');
select tests.authenticate_as_anon();
select is((select count(*)::int from public.public_gallery_photos), 1, 'photo_public_with_media_on');
select is((select count(*)::int from storage.objects where bucket_id = 'gallery'), 2, 'photo_files_served_with_media_on');
select tests.clear_authentication();

-- ══ Team management off ════════════════════════════════════════════════════════════════════════════
update public.club_entitlements set features = '{"matches":true,"scoring":true,"media":true}';
select tests.authenticate_as_persona('coach');
select tests.expect_error(pg_temp.pick(), 'FEATURE_DISABLED');
select tests.expect_error(format($$select public.announce_selection(%L)$$, pg_temp.tv('match')), 'FEATURE_DISABLED');
select throws_ok(format($$insert into public.availability_windows (season_id, title, starts_on, ends_on, deadline)
  select season_id, 'Round 2', current_date + 1, current_date + 2, now() + interval '1 day' from public.matches where id = %L$$, pg_temp.tv('match')),
  '42501', null, 'no_new_window');
select is(pg_temp.changed($$update public.availability_windows set title = 'x'$$), 0, 'window_not_editable');
select tests.authenticate_as_persona('player');
select tests.expect_error(format($$select public.submit_availability(%L, %L, 'available', null)$$, pg_temp.tv('window'), tests.player_id('player')), 'FEATURE_DISABLED');
select tests.expect_error(format($$select public.submit_match_availability(%L, %L, %L, 'available', null)$$, pg_temp.tv('window'), tests.player_id('player'), pg_temp.tv('match')), 'FEATURE_DISABLED');
select tests.expect_error(format($$select public.confirm_selection(%L, %L)$$, pg_temp.tv('match'), tests.player_id('player')), 'FEATURE_DISABLED');
select tests.expect_error(format($$select public.withdraw_selection(%L, %L, null)$$, pg_temp.tv('match'), tests.player_id('player')), 'FEATURE_DISABLED');
select tests.clear_authentication();
select private.send_availability_reminders();
select is((select count(*)::int from public.notifications where type = 'availability_reminder'), 0, 'no_reminder_with_team_management_off');
select tests.authenticate_as_persona('coach');
select lives_ok($$select public.save_gallery_album(null, 'Second', null, null, null, false)$$, 'gallery_unaffected_by_team_management');
select tests.clear_authentication();
-- Scoring depends on neither module.
update public.club_entitlements set features = '{"matches":true,"scoring":true}';
select tests.authenticate_as_persona('scorer');
select public.acquire_scoring_lock(pg_temp.tv('match'), '00000000-0000-4000-8000-000000000340');
select lives_ok(format($$select public.start_match(%L, %L::jsonb, %L::jsonb, 'home', 'bat')$$,
  pg_temp.tv('match'), tests.xi_json(pg_temp.tv('match'), true), tests.xi_json(pg_temp.tv('match'), false)), 'match_starts_with_both_off');
select tests.clear_authentication();

-- ══ Media off ══════════════════════════════════════════════════════════════════════════════════════
update public.club_entitlements set features = '{"matches":true,"scoring":true,"team_management":true}';
select tests.authenticate_as_anon();
select is((select count(*)::int from public.public_gallery_photos), 0, 'no_public_photos');
select is((select count(*)::int from public.public_gallery_people), 0, 'no_public_photo_names');
select is((select count(*)::int from storage.objects where bucket_id = 'gallery'), 0, 'photo_files_not_served');
select tests.authenticate_as_persona('coach');
select tests.expect_error($$select public.save_gallery_album(null, 'X', null, null, null, false)$$, 'FEATURE_DISABLED');
select tests.expect_error(format($$select public.set_gallery_photos_published(array[%L::uuid], false)$$, pg_temp.tv('photo')), 'FEATURE_DISABLED');
select tests.expect_error(format($$select public.delete_gallery_photo(%L)$$, pg_temp.tv('photo')), 'FEATURE_DISABLED');
select tests.authenticate_as_persona('admin');
select throws_ok($$insert into public.articles (title, slug, content_html, category) values ('B', 'b-340', '<p>x</p>', 'match_report')$$, '42501', null, 'no_new_article');
select is(pg_temp.changed($$update public.articles set title = 'x' where slug = 'hello-340'$$), 0, 'article_not_editable');
select is(pg_temp.changed($$delete from public.articles where slug = 'hello-340'$$), 0, 'article_not_deletable');
-- People keep control of their own data.
select tests.authenticate_as_persona('player');
select lives_ok(format($$select public.give_consent(%L, 'photo', 'v1')$$, tests.player_id('player')), 'photo_consent_given_with_media_off');
select lives_ok(format($$select public.withdraw_consent(%L)$$, (select id from public.consents where subject_player_id = tests.player_id('player') and kind = 'photo' order by given_at desc limit 1)), 'photo_consent_withdrawn_with_media_off');
select lives_ok($$select public.export_my_data()$$, 'export_with_media_off');
select lives_ok($$select public.prepare_my_erasure()$$, 'erasure_with_media_off');
select tests.clear_authentication();

-- ══ Back on: nothing was lost ══════════════════════════════════════════════════════════════════════
update public.club_entitlements set features = '{"matches":true,"scoring":true,"team_management":true,"media":true}';
select tests.authenticate_as_anon();
select is((select count(*)::int from public.public_gallery_photos), 1, 'photo_returns');
select tests.authenticate_as_persona('admin');
select is(pg_temp.changed($$update public.articles set title = 'Hello again' where slug = 'hello-340'$$), 1, 'article_editable_again');
select tests.clear_authentication();
select is((select count(*)::int from public.selections where match_id = pg_temp.tv('match') and announced_at is not null), 1, 'selection_kept');
select is((select count(*)::int from public.availability_windows where id = pg_temp.tv('window')), 1, 'window_kept');
select tests.make_persona('other_player');
select tests.authenticate_as_persona('other_player');
select lives_ok(format($$select public.submit_availability(%L, %L, 'available', null)$$, pg_temp.tv('window'), tests.player_id('other_player')), 'window_answerable_again');
select tests.clear_authentication();

select * from finish();
rollback;
