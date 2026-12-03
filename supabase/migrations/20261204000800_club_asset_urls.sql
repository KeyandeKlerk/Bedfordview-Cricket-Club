-- Club logo / favicon are uploaded to the club-assets bucket from /admin/settings and stored as the public URL.
-- Hosted storage is https; the local stack serves storage over http on loopback, so allow that too (nothing else).
alter table public.club_settings
  drop constraint club_settings_logo_url_check,
  drop constraint club_settings_favicon_url_check,
  add constraint club_settings_logo_url_check
    check (logo_url is null or logo_url ~* '^(https://|http://(127\.0\.0\.1|localhost)(:[0-9]+)?/)'),
  add constraint club_settings_favicon_url_check
    check (favicon_url is null or favicon_url ~* '^(https://|http://(127\.0\.0\.1|localhost)(:[0-9]+)?/)');
