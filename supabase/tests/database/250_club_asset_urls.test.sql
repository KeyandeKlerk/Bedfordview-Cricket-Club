-- Club asset URLs (20261204000800): https anywhere, http only on loopback (local storage).
begin;
select plan(5);

select lives_ok($$update public.club_settings set logo_url = 'https://x.supabase.co/storage/v1/object/public/club-assets/a.png'$$, 'https_logo_ok');
select lives_ok($$update public.club_settings set logo_url = 'http://127.0.0.1:54321/storage/v1/object/public/club-assets/a.png'$$, 'loopback_http_logo_ok');
select throws_ok($$update public.club_settings set logo_url = 'http://evil.example/a.png'$$, '23514', null, 'remote_http_logo_refused');
select throws_ok($$update public.club_settings set logo_url = 'http://127.0.0.1.evil.example/a.png'$$, '23514', null, 'loopback_lookalike_refused');
select throws_ok($$update public.club_settings set favicon_url = 'javascript:x'$$, '23514', null, 'favicon_scheme_refused');

select * from finish();
rollback;
