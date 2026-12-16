-- Local/dev seed ONLY. Applied by `supabase db reset`; never referenced by provisioning (P3) or CI deploys.
-- Personas (password 'Password123!' for all): admin@, coach@, scorer@, shop@, player@, guardian@ — @local.test.
-- Scoring is driven through the real RPCs under the scorer's JWT claims, so the data obeys every rule.
begin;
select set_config('app.source', 'seed', true);

-- ── Auth users (confirmed email + bcrypt password + email identity so password login works) ──
create temp table seed_users (kind text primary key, id uuid not null) on commit drop;
insert into seed_users values
  ('admin',    '00000000-0000-4000-8000-000000000001'),
  ('coach',    '00000000-0000-4000-8000-000000000002'),
  ('scorer',   '00000000-0000-4000-8000-000000000003'),
  ('shop',     '00000000-0000-4000-8000-000000000004'),
  ('player',   '00000000-0000-4000-8000-000000000005'),
  ('guardian', '00000000-0000-4000-8000-000000000006');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated',
       kind || '@local.test', extensions.crypt('Password123!', extensions.gen_salt('bf')), now(),
       '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', ''
  from seed_users;

insert into auth.identities (id, provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), id::text, id,
       jsonb_build_object('sub', id::text, 'email', kind || '@local.test', 'email_verified', true),
       'email', now(), now(), now()
  from seed_users;

-- ── Club + roles ────────────────────────────────────────────────────────────
select private.bootstrap_club(
  '{"name":"Local Dev Cricket Club","short_name":"LDCC","order_ref_prefix":"LDCC","contact_email":"info@local.test"}'::jsonb,
  (select id from seed_users where kind = 'admin'));
insert into public.user_roles (user_id, role)
select id, kind::public.capability from seed_users where kind in ('coach', 'scorer', 'shop');

-- ── Reference data ──────────────────────────────────────────────────────────
insert into public.seasons (name, start_date, end_date, is_active)
values ('2026/27', date '2026-09-01', date '2027-04-30', true);
insert into public.competitions (name, season_id, xi_size, overs_per_innings, match_format)
select 'Dev League', id, 11, 20, 't20' from public.seasons;
insert into public.grounds (name, location, capacity) values ('Main Oval', 'Local Dev Park', 500);
insert into public.opponents (canonical_name, short_name) values
  ('Riverside CC', 'Riverside'), ('Hillcrest CC', 'Hillcrest');

-- ── Players: 12 adults + 2 juniors (14) ─────────────────────────────────────
create temp table seed_players (n int primary key, id uuid not null default gen_random_uuid()) on commit drop;
insert into seed_players (n) select generate_series(1, 14);
insert into public.players (id, user_id, first_name, last_name, is_junior, jersey_number)
select sp.id,
       case sp.n when 1 then (select id from seed_users where kind = 'player') end,
       (array['Pat','Alex','Sam','Jordan','Chris','Lee','Taylor','Morgan','Riley','Casey','Devon','Robin','Jamie','Kai'])[sp.n],
       (array['Player','Adams','Baker','Clarke','Davies','Evans','Foster','Green','Hughes','Ismail','Jacobs','Khan','Lewis','Moyo'])[sp.n],
       sp.n > 12, sp.n
  from seed_players sp;
insert into public.player_guardians (guardian_user_id, player_id, relationship)
select (select id from seed_users where kind = 'guardian'), id, 'parent' from seed_players where n = 13;

-- ── Completed match, scored through the real RPCs ───────────────────────────
-- Same ball script as tests.seed_match(): [innings, batter, non_striker, bowler, patch] by batting order.
create temp table seed_ids (k text primary key, v uuid not null) on commit drop;
insert into seed_ids
select 'match', gen_random_uuid();
insert into public.matches (id, season_id, competition_id, opponent_id, ground_id, match_date, xi_size)
select (select v from seed_ids where k = 'match'), s.id, c.id,
       (select id from public.opponents where canonical_name = 'Riverside CC'),
       (select id from public.grounds limit 1), now() - interval '7 days', 11
  from public.seasons s, public.competitions c;

do $seed$
declare
  mid uuid := (select v from seed_ids where k = 'match');
  sess uuid := gen_random_uuid();
  inn uuid;
  seq int;
  spec jsonb;
  patch jsonb;
  ball jsonb;
  bat_side public.team_side;
  fld_side public.team_side;
  ours jsonb;
  theirs jsonb;
  balls constant jsonb := '[
    [1,1,2,11,{}],[1,1,2,11,{}],[1,1,2,11,{"extras_type":"bye","extras_runs":1}],[1,1,2,11,{}],[1,1,2,11,{}],[1,1,2,11,{}],
    [1,1,2,10,{"runs_off_bat":4,"is_boundary_four":true}],[1,1,2,10,{"runs_off_bat":6,"is_boundary_six":true}],
    [1,1,2,10,{"runs_off_bat":1}],[1,1,2,10,{"extras_type":"wide","extras_runs":1}],[1,1,2,10,{}],[1,1,2,10,{}],[1,1,2,10,{}],
    [1,1,2,11,{"dismissal_type":"bowled","dismissed":"b"}],[1,3,2,11,{}],
    [1,3,2,11,{"runs_off_bat":1,"dismissal_type":"run_out","dismissed":"n","fielder":3}],
    [1,3,4,11,{}],[1,3,4,11,{}],[1,3,4,11,{}],
    [1,3,4,10,{"extras_type":"penalty","extras_runs":5,"is_non_delivery":true}],
    [1,3,4,10,{"dismissal_type":"retired_hurt","dismissed":"b","is_non_delivery":true}],
    [1,5,4,10,{"runs_off_bat":2}],[1,5,4,10,{}],[1,5,4,10,{}],[1,5,4,10,{}],[1,5,4,10,{}],[1,5,4,10,{}],
    [2,1,2,11,{}],[2,1,2,11,{"dismissal_type":"caught","dismissed":"b","fielder":5}],
    [2,3,2,11,{"dismissal_type":"caught","dismissed":"b","fielder":11}],
    [2,4,2,11,{"extras_type":"wide","extras_runs":1}],[2,4,2,11,{}],[2,4,2,11,{}],[2,4,2,11,{}],
    [2,4,2,10,{"extras_type":"bye","extras_runs":1}],[2,4,2,10,{}],[2,4,2,10,{}],[2,4,2,10,{}],[2,4,2,10,{}],[2,4,2,10,{}]
  ]'::jsonb;
  function_mp constant text := 'select id from public.match_players where match_id = $1 and side = $2 and batting_order = $3';
  a uuid; b uuid; c uuid; d uuid; e uuid;
begin
  select jsonb_build_object('short_side', false, 'players', jsonb_agg(
           jsonb_build_object('player_id', p.id, 'is_captain', p.n = 1, 'is_keeper', p.n = 2, 'batting_order', p.n) order by p.n))
    into ours from seed_players p where p.n <= 11;
  select jsonb_build_object('short_side', false, 'players', jsonb_agg(
           jsonb_build_object('name', 'Riverside ' || i, 'is_captain', i = 1, 'is_keeper', i = 2, 'batting_order', i) order by i))
    into theirs from generate_series(1, 11) i;

  -- Scorer persona, as PostgREST would present it.
  perform set_config('request.jwt.claims', jsonb_build_object(
    'sub', (select id from seed_users where kind = 'scorer'), 'email', 'scorer@local.test',
    'role', 'authenticated', 'aal', 'aal1')::text, true);
  perform set_config('request.jwt.claim.sub', (select id::text from seed_users where kind = 'scorer'), true);

  set local role authenticated;

  perform public.acquire_scoring_lock(mid, sess);
  perform public.start_match(mid, ours, theirs, 'home', 'bat');
  for n in 1 .. 2 loop
    bat_side := (case n when 1 then 'home' else 'away' end)::public.team_side;
    fld_side := (case n when 1 then 'away' else 'home' end)::public.team_side;
    execute function_mp into a using mid, bat_side, 1;
    execute function_mp into b using mid, bat_side, 2;
    execute function_mp into c using mid, fld_side, 11;
    inn := public.start_innings(mid, n, a, b, c);
    seq := 1;
    for spec in select x from jsonb_array_elements(balls) x where (x ->> 0)::int = n loop
      patch := spec -> 4;
      execute function_mp into a using mid, bat_side, (spec ->> 1)::int;
      execute function_mp into b using mid, bat_side, (spec ->> 2)::int;
      execute function_mp into c using mid, fld_side, (spec ->> 3)::int;
      ball := jsonb_build_object('id', gen_random_uuid(), 'innings_id', inn,
        'batter_id', a, 'non_striker_id', b, 'bowler_id', c) || (patch - 'dismissed' - 'fielder');
      if patch ? 'dismissed' then
        execute function_mp into d using mid, bat_side,
          case patch ->> 'dismissed' when 'b' then (spec ->> 1)::int else (spec ->> 2)::int end;
        ball := ball || jsonb_build_object('dismissed_player_id', d);
      end if;
      if patch ? 'fielder' then
        execute function_mp into e using mid, fld_side, (patch ->> 'fielder')::int;
        ball := ball || jsonb_build_object('fielder_id', e);
      end if;
      perform public.record_ball(ball, seq, sess);
      seq := seq + 1;
    end loop;
    perform public.end_innings(inn, 'Seed innings', sess);
  end loop;
  perform public.complete_match(mid, sess);

  reset role;
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('app.source', 'seed', true);
end;
$seed$;

-- ── Upcoming fixture with an open availability window ───────────────────────
insert into public.availability_windows (season_id, title, starts_on, ends_on, deadline)
select id, 'Next fixture availability', current_date + 4, current_date + 6, now() + interval '3 days'
  from public.seasons;
insert into public.matches (season_id, competition_id, opponent_id, ground_id, match_date, xi_size, availability_window_id)
select s.id, c.id, (select id from public.opponents where canonical_name = 'Hillcrest CC'),
       (select id from public.grounds limit 1), now() + interval '5 days', 11,
       (select id from public.availability_windows limit 1)
  from public.seasons s, public.competitions c;

-- ── Club contact + bank details (local dev samples) ─────────────────────────
update public.club_settings set
  junior_display = 'first_name_initial', -- level 1; a new club starts at 'full'
  address = '12 Example Road, Sampletown, 2000',
  social_links = '{"facebook":"https://www.facebook.com/example-club","instagram":"https://www.instagram.com/example_club"}',
  bank_name = 'Sample Bank', bank_account_name = 'Local Dev Cricket Club',
  bank_account_number = '1234567890', bank_branch_code = '250655';

-- ── Shop ────────────────────────────────────────────────────────────────────
insert into public.products (name, description, category, price_cents, sizes) values
  ('Club Playing Shirt', 'Official playing shirt', 'kit', 45000, array['S','M','L','XL']);
insert into public.products (name, description, category, membership_tier, price_cents) values
  ('Senior Membership', E'Annual senior membership\nAll home matches\nClub events', 'membership', 'senior', 120000);

commit;
