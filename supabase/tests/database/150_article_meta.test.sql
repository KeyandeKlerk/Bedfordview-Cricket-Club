begin;
select plan(6);

select tests.create_user('meta_admin');
select tests.make_persona('admin');
select tests.make_persona('coach');

select tests.authenticate_as_persona('admin');
select lives_ok($$insert into public.articles (slug, title, content_html, published_at, cover_image_alt, meta_description)
  values ('meta-pub', 'Published', '<p>x</p>', now() - interval '1 hour', 'A bat on grass', 'Short summary')$$,
  'admin_can_set_alt_and_meta');
select lives_ok($$insert into public.articles (slug, title, content_html, cover_image_alt, meta_description)
  values ('meta-draft', 'Draft', '', 'draft alt', 'draft meta')$$, 'admin_can_set_on_draft');
select throws_ok($$update public.articles set meta_description = repeat('x', 301) where slug = 'meta-pub'$$, '23514', null, 'meta_length_limited');
select throws_ok($$update public.articles set cover_image_alt = repeat('x', 301) where slug = 'meta-pub'$$, '23514', null, 'alt_length_limited');
select tests.clear_authentication();

select tests.authenticate_as_anon();
select is((select meta_description || '|' || cover_image_alt from public.articles where slug = 'meta-pub'), 'Short summary|A bat on grass', 'anon_reads_published_meta');
select is((select count(*)::int from public.articles where slug = 'meta-draft'), 0, 'anon_cannot_read_draft');
select tests.clear_authentication();

select * from finish();
rollback;
