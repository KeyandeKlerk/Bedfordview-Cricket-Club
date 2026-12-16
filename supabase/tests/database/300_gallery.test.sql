-- P4-8: gallery. Role matrix, the one visibility rule (published + consented) across table, view and storage,
-- consent withdrawal, junior rules, POPIA export/erasure, suspension.
begin;
select plan(68);
update public.club_settings set junior_display = 'first_name_initial';

select tests.make_persona('player');
select tests.make_persona('other_player');
select tests.make_persona('guardian');
select tests.make_persona('coach');
select tests.make_persona('shop');
select tests.make_persona('admin');

create temp table t (k text primary key, v text);
grant select, insert, update on t to anon, authenticated;
create function pg_temp.tv(k text) returns uuid language sql stable as $$ select v::uuid from t where t.k = tv.k $$;
-- Puts the two files of a photo in the bucket the way the storage API would (as owner; policies are tested apart).
create function pg_temp.fake_upload(a uuid, p uuid) returns void language sql as $$
  insert into storage.objects (bucket_id, name, metadata) values
    ('gallery', a || '/' || p || '.jpg', '{"mimetype":"image/jpeg","size":1000}'),
    ('gallery', a || '/' || p || '-thumb.jpg', '{"mimetype":"image/jpeg","size":100}') $$;
create function pg_temp.visible_photos() returns text[] language sql stable as $$
  select coalesce(array_agg(alt_text order by alt_text), '{}') from public.gallery_photos $$;
create function pg_temp.visible_objects() returns bigint language sql stable as $$
  select count(*) from storage.objects where bucket_id = 'gallery' $$;
grant execute on all functions in schema pg_temp to anon, authenticated;

-- Consents (as owner): Pat (adult) consented, Olive never, the junior consented by their guardian.
insert into public.consents (subject_player_id, given_by_user_id, kind, version)
values (tests.player_id('player'), tests.user_id('player'), 'photo', 'v1'),
       (tests.player_id('junior'), tests.user_id('guardian'), 'photo', 'v1');
-- A second junior whose "consent" was given by someone who is not their guardian.
insert into public.players (first_name, last_name, is_junior) values ('Jo', 'Junior', true);
insert into t select 'junior2', id::text from public.players where first_name = 'Jo';
insert into public.consents (subject_player_id, given_by_user_id, kind, version)
values (pg_temp.tv('junior2'), tests.user_id('player'), 'photo', 'v1');

-- ══ Who may manage ═════════════════════════════════════════════════════════════════════════════════
select tests.authenticate_as_anon();
select throws_ok($$select public.save_gallery_album(null, 'X', null, null, null, false)$$, '42501', null, 'anon_cannot_call_gallery_rpc');
select tests.authenticate_as_persona('player');
select tests.expect_error($$select public.save_gallery_album(null, 'X', null, null, null, false)$$, 'FORBIDDEN');
select tests.authenticate_as_persona('shop');
select tests.expect_error($$select public.save_gallery_album(null, 'X', null, null, null, false)$$, 'FORBIDDEN');
select tests.authenticate_as_persona('coach');
select tests.expect_error($$select public.save_gallery_album(null, '  ', null, null, null, false)$$, 'INVALID_INPUT');
select tests.expect_error($$select public.save_gallery_album(null, 'X', null, null, gen_random_uuid(), false)$$, 'INVALID_INPUT');
insert into t select 'album', public.save_gallery_album(null, ' Season opener ', 'Day one', date '2026-10-10', null, false)::text;
select is((select title from public.gallery_albums where id = pg_temp.tv('album')), 'Season opener', 'coach_creates_album_trimmed');
select tests.authenticate_as_persona('admin');
select lives_ok(format($$select public.save_gallery_album('%s', 'Season opener', 'Day one', date '2026-10-10', null, false)$$, pg_temp.tv('album')), 'admin_edits_album');
select tests.expect_error(format($$select public.save_gallery_album(gen_random_uuid(), 'X', null, null, null, false)$$), 'NOT_FOUND');
select tests.clear_authentication();

-- ══ Photos ═════════════════════════════════════════════════════════════════════════════════════════
insert into t select 'p1', gen_random_uuid()::text;  -- Pat (consented)
insert into t select 'p2', gen_random_uuid()::text;  -- Pat + Olive (Olive never consented)
insert into t select 'p3', gen_random_uuid()::text;  -- the junior (guardian consent)
insert into t select 'p4', gen_random_uuid()::text;  -- nobody tagged
insert into t select 'p5', gen_random_uuid()::text;  -- junior2 (consent not from a guardian)
select pg_temp.fake_upload(pg_temp.tv('album'), pg_temp.tv(k)) from (values ('p1'), ('p2'), ('p3'), ('p4'), ('p5')) v(k);

select tests.authenticate_as_persona('coach');
select tests.expect_error(format($$select public.add_gallery_photo('%s', '%s', 'alt', null, 10, 10)$$, gen_random_uuid(), pg_temp.tv('album')), 'INVALID_INPUT'); -- no files
select tests.expect_error(format($$select public.add_gallery_photo('%s', '%s', ' ', null, 10, 10)$$, pg_temp.tv('p1'), pg_temp.tv('album')), 'INVALID_INPUT'); -- no alt text
select tests.expect_error(format($$select public.add_gallery_photo('%s', gen_random_uuid(), 'alt', null, 10, 10)$$, pg_temp.tv('p1')), 'NOT_FOUND');
select lives_ok(format($$select public.add_gallery_photo('%s', '%s', 'P1', 'caption one', 1600, 900)$$, pg_temp.tv('p1'), pg_temp.tv('album')), 'coach_registers_photo');
select public.add_gallery_photo(pg_temp.tv('p2'), pg_temp.tv('album'), 'P2', null, 1600, 900);
select public.add_gallery_photo(pg_temp.tv('p3'), pg_temp.tv('album'), 'P3', null, 1600, 900);
select public.add_gallery_photo(pg_temp.tv('p4'), pg_temp.tv('album'), 'P4', null, 1600, 900);
select public.add_gallery_photo(pg_temp.tv('p5'), pg_temp.tv('album'), 'P5', null, 1600, 900);
select is((select array_agg(sort_order order by alt_text) from public.gallery_photos), array[0,1,2,3,4], 'photos_numbered_in_upload_order');
select is((select is_published from public.gallery_photos where id = pg_temp.tv('p1')), false, 'new_photo_is_a_draft');
select tests.expect_error(format($$select public.update_gallery_photo('%s', 'P1', null, array[gen_random_uuid()])$$, pg_temp.tv('p1')), 'INVALID_INPUT');
select public.update_gallery_photo(pg_temp.tv('p1'), 'P1', 'caption one', array[tests.player_id('player')]);
select public.update_gallery_photo(pg_temp.tv('p2'), 'P2', null, array[tests.player_id('player'), tests.player_id('other_player')]);
select public.update_gallery_photo(pg_temp.tv('p3'), 'P3', null, array[tests.player_id('junior')]);
select public.update_gallery_photo(pg_temp.tv('p5'), 'P5', null, array[pg_temp.tv('junior2')]);
select is((select count(*) from public.gallery_photo_players), 5::bigint, 'tags_saved');
select public.update_gallery_photo(pg_temp.tv('p2'), 'P2', null, array[tests.player_id('player'), tests.player_id('other_player')]);
select is((select count(*) from public.gallery_photo_players where photo_id = pg_temp.tv('p2')), 2::bigint, 'retagging_is_idempotent');
select tests.clear_authentication();

-- ══ Drafts are invisible to the public, visible to staff ═══════════════════════════════════════════
select tests.authenticate_as_anon();
select is(pg_temp.visible_photos(), '{}'::text[], 'anon_sees_no_draft_photos');
select is((select count(*) from public.gallery_albums), 0::bigint, 'anon_sees_no_draft_album');
select is(pg_temp.visible_objects(), 0::bigint, 'anon_sees_no_draft_files');
select throws_ok($$select * from public.gallery_photo_players$$, '42501', null, 'anon_cannot_read_tags_table');
select tests.authenticate_as_persona('other_player');
select is(pg_temp.visible_photos(), '{}'::text[], 'member_sees_no_draft_photos');
select is(pg_temp.visible_objects(), 0::bigint, 'member_sees_no_draft_files');
select is((select count(*) from public.gallery_photo_players), 0::bigint, 'member_cannot_see_tags');
select tests.authenticate_as_persona('coach');
select is(array_length(pg_temp.visible_photos(), 1), 5, 'coach_sees_drafts');
select is(pg_temp.visible_objects(), 10::bigint, 'coach_sees_draft_files');
select tests.clear_authentication();

-- ══ Publish everything: only cleared photos reach the public ═══════════════════════════════════════
select tests.authenticate_as_persona('coach');
select is(public.set_gallery_photos_published(array(select id from public.gallery_photos), true), 5, 'publish_photos');
select public.save_gallery_album(pg_temp.tv('album'), 'Season opener', 'Day one', date '2026-10-10', null, true);
select tests.clear_authentication();

select tests.authenticate_as_anon();
select is(pg_temp.visible_photos(), array['P1', 'P3', 'P4'], 'anon_sees_only_consented_or_untagged_photos');
select is(pg_temp.visible_objects(), 6::bigint, 'anon_storage_matches_the_same_rule');
select is((select count(*) from storage.objects where bucket_id = 'gallery' and name like '%' || pg_temp.tv('p2') || '%'), 0::bigint, 'anon_cannot_read_blocked_photo_file');
select is((select count(*) from storage.objects where bucket_id = 'gallery' and name like '%' || pg_temp.tv('p5') || '%'), 0::bigint, 'junior_consent_must_come_from_a_guardian');
select is((select array_agg(display_name order by display_name) from public.public_gallery_people), array['Pat Player', 'Sam S.'], 'people_view_applies_junior_display_and_skips_blocked');
select is((select count(*) from public.gallery_albums), 1::bigint, 'anon_sees_published_album');
select tests.authenticate_as_persona('other_player');
select is(pg_temp.visible_photos(), array['P1', 'P3', 'P4'], 'member_sees_the_same_set');
select tests.authenticate_as_persona('coach');
select is(array_length(pg_temp.visible_photos(), 1), 5, 'coach_still_sees_everything');
select is((select array_agg(alt_text order by alt_text) from public.public_gallery_photos), array['P1', 'P3', 'P4'], 'public_view_is_honest_for_staff_too');
select is((select array_agg(player_id order by player_id) from public.gallery_tag_status where photo_id = pg_temp.tv('p2') and not is_cleared),
  array[tests.player_id('other_player')], 'staff_see_who_blocks_a_photo');
select tests.clear_authentication();

-- ══ Withdrawal hides at once; a new consent brings it back ═════════════════════════════════════════
select tests.authenticate_as_persona('player');
select public.withdraw_consent((select id from public.consents where subject_player_id = tests.player_id('player') and kind = 'photo'));
select tests.authenticate_as_anon();
select is(pg_temp.visible_photos(), array['P3', 'P4'], 'withdrawal_hides_published_photo_in_table');
select is(pg_temp.visible_objects(), 4::bigint, 'withdrawal_hides_files_in_storage');
select is((select array_agg(display_name) from public.public_gallery_people), array['Sam S.'], 'withdrawal_hides_names');
select tests.authenticate_as_persona('player');
select public.give_consent(tests.player_id('player'), 'photo', 'v2');
select tests.authenticate_as_anon();
select is(pg_temp.visible_photos(), array['P1', 'P3', 'P4'], 'giving_consent_again_restores_the_photo');

select tests.authenticate_as_persona('guardian');
select public.withdraw_consent((select id from public.consents where subject_player_id = tests.player_id('junior') and kind = 'photo'));
select tests.authenticate_as_anon();
select is(pg_temp.visible_photos(), array['P1', 'P4'], 'guardian_withdrawal_hides_junior_photo');
select tests.authenticate_as_persona('guardian');
select public.give_consent(tests.player_id('junior'), 'photo', 'v2');
select tests.clear_authentication();

-- junior_display = hidden: the club does not show that junior publicly at all.
update public.club_settings set junior_display = 'hidden';
select tests.authenticate_as_anon();
select is(pg_temp.visible_photos(), array['P1', 'P4'], 'hidden_juniors_photos_are_not_public');
select tests.clear_authentication();
update public.club_settings set junior_display = 'full';
select tests.authenticate_as_anon();
select is((select array_agg(display_name order by display_name) from public.public_gallery_people), array['Pat Player', 'Sam Smith'], 'full_display_shows_full_junior_name');
select tests.clear_authentication();
update public.club_settings set junior_display = 'first_name_initial';

-- An archived (removed) player blocks their photos.
update public.players set archived_at = now() where id = tests.player_id('junior');
select tests.authenticate_as_anon();
select is(pg_temp.visible_photos(), array['P1', 'P4'], 'archived_player_blocks_photo');
select tests.clear_authentication();
update public.players set archived_at = null where id = tests.player_id('junior');

-- ══ Unpublish ══════════════════════════════════════════════════════════════════════════════════════
select tests.authenticate_as_persona('coach');
select is(public.set_gallery_photos_published(array[pg_temp.tv('p4')], false), 1, 'unpublish_one_photo');
select tests.authenticate_as_anon();
select is(pg_temp.visible_photos(), array['P1', 'P3'], 'unpublished_photo_disappears');
select tests.authenticate_as_persona('coach');
select public.save_gallery_album(pg_temp.tv('album'), 'Season opener', 'Day one', date '2026-10-10', null, false);
select tests.authenticate_as_anon();
select is(pg_temp.visible_photos(), '{}'::text[], 'unpublished_album_hides_all_its_photos');
select is(pg_temp.visible_objects(), 0::bigint, 'unpublished_album_hides_all_its_files');
select tests.authenticate_as_persona('coach');
select public.save_gallery_album(pg_temp.tv('album'), 'Season opener', 'Day one', date '2026-10-10', null, true);

-- ══ Order, delete ══════════════════════════════════════════════════════════════════════════════════
select tests.expect_error(format($$select public.reorder_gallery_photos('%s', array['%s', gen_random_uuid()])$$, pg_temp.tv('album'), pg_temp.tv('p1')), 'INVALID_INPUT');
select public.reorder_gallery_photos(pg_temp.tv('album'), array[pg_temp.tv('p4'), pg_temp.tv('p3'), pg_temp.tv('p1')]);
select is((select array_agg(alt_text order by sort_order) from public.gallery_photos where id in (pg_temp.tv('p4'), pg_temp.tv('p3'), pg_temp.tv('p1'))),
  array['P4', 'P3', 'P1'], 'reorder_sets_sort_order');
select lives_ok(format($$select public.delete_gallery_photo('%s')$$, pg_temp.tv('p4')), 'coach_deletes_photo');
select tests.expect_error(format($$select public.delete_gallery_photo('%s')$$, pg_temp.tv('p4')), 'NOT_FOUND');

-- ══ Storage write policies ═════════════════════════════════════════════════════════════════════════
select tests.authenticate_as_persona('shop');
select throws_ok(format($$insert into storage.objects (bucket_id, name, metadata) values ('gallery', '%s/%s.jpg', '{}')$$, gen_random_uuid(), gen_random_uuid()),
  '42501', null, 'shop_cannot_upload_to_gallery');
select tests.authenticate_as_persona('coach');
select lives_ok(format($$insert into storage.objects (bucket_id, name, metadata) values ('gallery', '%s/%s.jpg', '{}')$$, gen_random_uuid(), gen_random_uuid()), 'coach_can_upload_to_gallery');
select throws_ok($$insert into storage.objects (bucket_id, name, metadata) values ('gallery', 'anything.jpg', '{}')$$, '42501', null, 'upload_path_must_be_album_slash_photo');
select tests.authenticate_as_anon();
select throws_ok(format($$insert into storage.objects (bucket_id, name, metadata) values ('gallery', '%s/%s.jpg', '{}')$$, gen_random_uuid(), gen_random_uuid()),
  '42501', null, 'anon_cannot_upload_to_gallery');
select tests.clear_authentication();
select is((select public from storage.buckets where id = 'gallery'), false, 'gallery_bucket_is_private');

-- ══ POPIA ══════════════════════════════════════════════════════════════════════════════════════════
select tests.authenticate_as_persona('player');
select is(jsonb_array_length(public.export_my_data() -> 'photo_tags'), 2, 'export_includes_photo_tags');
select is((public.export_my_data() -> 'photo_tags' -> 0 ->> 'album'), 'Season opener', 'export_tag_names_the_album');
select public.prepare_my_erasure();
select tests.clear_authentication();
select is((select count(*) from public.gallery_photo_players where player_id = tests.player_id('player')), 0::bigint, 'erasure_removes_tags');
select is((select is_published from public.gallery_photos where id = pg_temp.tv('p1')), false, 'erasure_unpublishes_the_persons_photos');
select is((select count(*) from public.gallery_photos where id = pg_temp.tv('p2')), 1::bigint, 'erasure_keeps_the_photos_themselves');

-- ══ Album delete + suspension ══════════════════════════════════════════════════════════════════════
select tests.authenticate_as_persona('coach');
select lives_ok(format($$select public.delete_gallery_album('%s')$$, pg_temp.tv('album')), 'coach_deletes_album');
select is((select count(*) from public.gallery_photos), 0::bigint, 'album_delete_cascades_to_photos');
select is((select count(*) from public.gallery_photo_players), 0::bigint, 'album_delete_cascades_to_tags');
select tests.clear_authentication();
update public.club_entitlements set billing_status = 'suspended';
select tests.authenticate_as_persona('coach');
select tests.expect_error($$select public.save_gallery_album(null, 'X', null, null, null, false)$$, 'CLUB_SUSPENDED');
select throws_ok(format($$insert into storage.objects (bucket_id, name, metadata) values ('gallery', '%s/%s.jpg', '{}')$$, gen_random_uuid(), gen_random_uuid()),
  '42501', null, 'suspended_club_cannot_upload');
select tests.clear_authentication();

select * from finish();
rollback;
