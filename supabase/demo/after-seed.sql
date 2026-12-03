-- Demo overlay, applied after supabase/seed.sql by scripts/reset-demo.mjs (P3-5). Demo deployments only.
-- Personas keep the seed's logins (admin@, coach@, scorer@, shop@, player@, guardian@local.test /
-- Password123!) so the demo banner can list them; the club takes demo branding.
begin;
select private.assert_demo();
select set_config('app.source', 'demo-reset', true);

update public.club_settings set
  name = 'Riverside Cricket Club', short_name = 'RCC', order_ref_prefix = 'RCC',
  contact_email = 'hello@riverside.example',
  address = '1 Riverside Lane, Sampletown',
  bank_account_name = 'Riverside Cricket Club';

-- The dev seed's opponent "Riverside CC" would clash with the demo club's own name.
update public.opponents set canonical_name = 'Northfield CC', short_name = 'Northfield'
 where canonical_name = 'Riverside CC';

commit;
