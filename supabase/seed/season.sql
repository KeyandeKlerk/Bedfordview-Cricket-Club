-- Full-season overlay. Local/dev ONLY, applied on top of supabase/seed.sql: `npm run db:reset && npm run db:seed:season`.
-- Not in config.jsonc's sql_paths, so `db:reset` alone (and every e2e / integration run) keeps the small seed.
--
-- Adds a played-out 2026/27 season (12 more completed matches, league + cup, professional-mode annotations for
-- analytics), a completed 2025/26 season (12 matches, club mode) for career stats and records, 10 more players,
-- an Under-15 side (13 more juniors, a U15 league in both seasons: 14 matches, played after the senior ones on a
-- separate random seed so adding juniors never changes a senior result),
-- 4 more opponents with grounds, availability windows + responses and announced selections for every 2026/27
-- fixture (player reliability), memberships, and published match reports and club news.
--
-- Every ball is simulated (deterministic: setseed) and recorded through the real scoring RPCs under the scorer
-- persona's JWT, as supabase/seed.sql does, so the data obeys every server rule.
begin;
select set_config('app.source', 'seed-season', true) \gset
select setseed(0.2026) \gset

do $guard$
begin
  if not exists (select 1 from auth.users where id = '00000000-0000-4000-8000-000000000003') then
    raise exception 'Run supabase/seed.sql first (npm run db:reset).';
  end if;
  if exists (select 1 from public.seasons where name = '2025/26') then
    raise exception 'The season overlay is already applied. Run npm run db:reset first.';
  end if;
end;
$guard$;

-- ── The club, made to look like a real one (the base seed's names stay for the tests) ──
update public.club_settings set
  name = 'Bedfordview Cricket Club', short_name = 'BCC', order_ref_prefix = 'BCC',
  contact_email = 'info@bedfordviewcricket.co.za',
  address = 'Bedfordview Oval, Bedfordview, Johannesburg, 2007',
  social_links = '{"facebook":"https://www.facebook.com/bedfordviewcricket","instagram":"https://www.instagram.com/bedfordviewcricket"}',
  bank_name = 'First National Bank', bank_account_name = 'Bedfordview Cricket Club',
  bank_account_number = '62841903275', bank_branch_code = '250655';

-- The base seed's scripted match (21/2 off four overs, a penalty and a retirement) is replaced by a simulated one.
delete from public.notifications n where n.data ->> 'match_id' in (select i.match_id::text from public.innings i where i.end_reason = 'Seed innings');
delete from public.matches where id in (select i.match_id from public.innings i where i.end_reason = 'Seed innings');
delete from public.opposition_players where name ~ '^Riverside \d+$';

update public.opponents set canonical_name = 'Edenvale CC', short_name = 'Edenvale' where canonical_name = 'Riverside CC';
update public.opponents set canonical_name = 'Kensington CC', short_name = 'Kensington' where canonical_name = 'Hillcrest CC';
update public.grounds set name = 'Bedfordview Oval', location = 'Bedfordview', capacity = 600 where name = 'Main Oval';
update public.competitions set name = 'Premier T20 League', max_overs_per_bowler = 4 where name = 'Dev League';
update public.availability_windows w set title = format('vs Kensington CC, %s', to_char(m.match_date at time zone 'Africa/Johannesburg', 'FMDD Mon'))
  from public.matches m where m.availability_window_id = w.id;

update public.products set name = 'BCC Playing Shirt',
  description = E'Official short-sleeve playing shirt in club colours\nMoisture-wicking fabric\nEmbroidered club crest'
 where name = 'Club Playing Shirt';
update public.products set description = E'Annual senior membership\nSelection for league and cup sides\nNets and coaching sessions\nMember rates at the clubhouse'
 where name = 'Senior Membership';
insert into public.products (name, description, category, price_cents, sizes) values
  ('BCC Training Shirt', 'Lightweight training top for nets and warm-ups', 'kit', 32000, array['S','M','L','XL','XXL']),
  ('BCC Cap', 'Navy club cap with embroidered crest', 'kit', 22000, null),
  ('BCC Hoodie', E'Heavyweight club hoodie\nFront pocket\nCrest on the chest', 'kit', 55000, array['S','M','L','XL']);
insert into public.products (name, description, category, membership_tier, price_cents) values
  ('Junior Membership', E'Annual junior membership (under 18)\nWeekly coaching\nJunior league fixtures', 'membership', 'junior', 60000),
  ('Social Membership', E'For supporters and families\nClubhouse access and club events', 'membership', 'social', 35000);

-- ── Reference data ──────────────────────────────────────────────────────────
insert into public.seasons (name, start_date, end_date, is_active)
values ('2025/26', date '2025-09-01', date '2026-04-30', false);

insert into public.competitions (name, season_id, type, match_format, overs_per_innings, max_overs_per_bowler, xi_size)
select 'Premier T20 League', id, 'league'::public.competition_type, 't20'::public.match_format, 20, 4, 11 from public.seasons where name = '2025/26'
union all
select 'Presidents'' Cup', id, 'cup', 'club', 35, 7, 11 from public.seasons where name = '2025/26'
union all
select 'Presidents'' Cup', id, 'cup', 'club', 35, 7, 11 from public.seasons where name = '2026/27';
insert into public.competitions (name, season_id, type, category, match_format, overs_per_innings, max_overs_per_bowler, xi_size)
select 'Under-15 League', id, 'league'::public.competition_type, 'junior', 't20'::public.match_format, 20, 4, 11
  from public.seasons where name in ('2025/26', '2026/27');

insert into public.opponents (canonical_name, short_name) values
  ('Primrose CC', 'Primrose'), ('Boksburg CC', 'Boksburg'), ('Kempton Park CC', 'Kempton Park'), ('Alberton CC', 'Alberton');
insert into public.grounds (name, location, capacity) values
  ('Edenvale Sports Club', 'Edenvale', 400), ('Kensington Sports Club', 'Kensington', 350), ('Primrose Park', 'Primrose', 250),
  ('Boksburg Oval', 'Boksburg', 500), ('Kempton Park Sports Ground', 'Kempton Park', 300), ('Alberton Oval', 'Alberton', 350);

create temp table sp_opp (short text primary key, opp_id uuid, ground_id uuid) on commit drop;
insert into sp_opp
select o.short_name, o.id, g.id
  from public.opponents o
  join public.grounds g on g.location = o.short_name;

-- ── Squad: real-sounding names for the 14 seeded players, and 10 more adults ──
update public.players p set first_name = t.f, last_name = t.l
  from unnest(array['Liam','Ruan','Jason','Michael','Sizwe','Dean','Craig','Yusuf','Tiaan','Brandon','Kabelo','Ashwin','Joshua','Daniel'],
              array['Pretorius','Venter','Naidoo','Coetzee','Mthembu','Erasmus','Wessels','Cassim','Booysen','Peters','Molefe','Reddy','Mahlangu','Kruger'],
              array[1,2,3,4,5,6,7,8,9,10,11,12,13,14]) as t(f, l, j)
 where p.jersey_number = t.j;
insert into public.players (first_name, last_name, is_junior, jersey_number)
select f, l, false, j
  from unnest(array['Lwazi','Kiran','Werner','Mpho','Luke','Zaheer','Hendrik','Tshepo','Ryan','Matthew'],
              array['Ndlovu','Govender','du Toit','Sithole','van Wyk','Ebrahim','Botha','Maseko','Fourie','Jacobs'],
              array[15,16,17,18,19,20,21,22,23,24]) as t(f, l, j);
insert into public.players (first_name, last_name, is_junior, jersey_number)
select f, l, true, j
  from unnest(array['Connor','Lethabo','Arjun','Jayden','Neo','Ruben','Zayd','Caleb','Siyabonga','Dylan','Tristan','Ayaan','Kgosi'],
              array['Wilson','Mokoena','Pillay','Adams','Khumalo','Steyn','Hassan','Fourie','Zulu','Meyer','Louw','Moosa','Tau'],
              array[25,26,27,28,29,30,31,32,33,34,35,36,37]) as t(f, l, j);

-- n = jersey number. bat/bowl are skills (0-1); avail is how often they are picked; keeper = can keep wicket.
-- sq: the sides they play for; javail: how often they play for the U15s.
create temp table sp (n int primary key, id uuid, bat real, bowl real, btype text, keeper boolean, avail real,
                      role text, bat_style text, sq text[] not null default '{senior}', javail real) on commit drop;
insert into sp (n, bat, bowl, btype, keeper, avail, role, bat_style) values
  ( 1, .78, .45, 'right_arm_medium',   false, .97, 'All-rounder',         'Right-hand bat'),
  ( 2, .62, .00, null,                 true,  .92, 'Wicket-keeper',       'Right-hand bat'),
  ( 3, .84, .10, 'right_arm_off_spin', false, .92, 'Batter',              'Left-hand bat'),
  ( 4, .70, .30, 'right_arm_off_spin', false, .85, 'Batter',              'Right-hand bat'),
  ( 5, .55, .56, 'left_arm_medium',    false, .82, 'All-rounder',         'Left-hand bat'),
  ( 6, .42, .74, 'right_arm_fast',     false, .88, 'Bowler',              'Right-hand bat'),
  ( 7, .66, .20, 'right_arm_medium',   false, .75, 'Batter',              'Right-hand bat'),
  ( 8, .35, .72, 'right_arm_leg_spin', false, .86, 'Bowler',              'Right-hand bat'),
  ( 9, .30, .76, 'left_arm_fast',      false, .82, 'Bowler',              'Left-hand bat'),
  (10, .26, .66, 'right_arm_medium',   false, .78, 'Bowler',              'Right-hand bat'),
  (11, .22, .62, 'left_arm_orthodox',  false, .74, 'Bowler',              'Left-hand bat'),
  (12, .58, .40, 'right_arm_off_spin', false, .70, 'All-rounder',         'Right-hand bat'),
  (13, .40, .35, 'right_arm_medium',   false, .28, 'All-rounder',         'Right-hand bat'),
  (14, .46, .20, 'right_arm_off_spin', false, .25, 'Batter',              'Left-hand bat'),
  (15, .74, .15, 'right_arm_medium',   false, .72, 'Batter',              'Right-hand bat'),
  (16, .50, .60, 'right_arm_off_spin', false, .60, 'All-rounder',         'Right-hand bat'),
  (17, .50, .00, null,                 true,  .50, 'Wicket-keeper',       'Right-hand bat'),
  (18, .30, .66, 'right_arm_fast',     false, .62, 'Bowler',              'Right-hand bat'),
  (19, .60, .30, 'right_arm_medium',   false, .55, 'Batter',              'Left-hand bat'),
  (20, .34, .58, 'left_arm_chinaman',  false, .50, 'Bowler',              'Left-hand bat'),
  (21, .55, .46, 'right_arm_medium',   false, .52, 'All-rounder',         'Right-hand bat'),
  (22, .25, .56, 'right_arm_medium',   false, .45, 'Bowler',              'Right-hand bat'),
  (23, .66, .00, null,                 false, .45, 'Batter',              'Right-hand bat'),
  (24, .40, .42, 'left_arm_medium',    false, .40, 'All-rounder',         'Left-hand bat');
insert into sp (n, bat, bowl, btype, keeper, avail, role, bat_style, sq, javail) values
  (25, .55, .10, 'right_arm_medium',   false, 0, 'Batter',        'Right-hand bat', '{junior}', .90),
  (26, .38, .60, 'right_arm_fast',     false, 0, 'Bowler',        'Right-hand bat', '{junior}', .90),
  (27, .50, .45, 'right_arm_off_spin', false, 0, 'All-rounder',   'Right-hand bat', '{junior}', .85),
  (28, .44, .15, null,                 false, 0, 'Batter',        'Left-hand bat',  '{junior}', .80),
  (29, .25, .58, 'left_arm_medium',    false, 0, 'Bowler',        'Left-hand bat',  '{junior}', .85),
  (30, .42, .00, null,                 true,  0, 'Wicket-keeper', 'Right-hand bat', '{junior}', .92),
  (31, .30, .55, 'right_arm_leg_spin', false, 0, 'Bowler',        'Right-hand bat', '{junior}', .80),
  (32, .35, .50, 'right_arm_medium',   false, 0, 'Bowler',        'Right-hand bat', '{junior}', .75),
  (33, .48, .30, 'right_arm_medium',   false, 0, 'Batter',        'Right-hand bat', '{junior}', .70),
  (34, .33, .00, null,                 true,  0, 'Wicket-keeper', 'Right-hand bat', '{junior}', .55),
  (35, .22, .52, 'left_arm_fast',      false, 0, 'Bowler',        'Left-hand bat',  '{junior}', .65),
  (36, .28, .50, 'left_arm_orthodox',  false, 0, 'Bowler',        'Left-hand bat',  '{junior}', .60),
  (37, .36, .20, 'right_arm_medium',   false, 0, 'All-rounder',   'Right-hand bat', '{junior}', .50);
-- One pass over every row (an extra update would reorder them, and the order decides which random draw each player gets).
update sp set id = p.id,
       sq = case when sp.n in (13, 14) then '{senior,junior}' else sp.sq end,
       javail = case sp.n when 13 then .95 when 14 then .9 else sp.javail end
  from public.players p where p.jersey_number = sp.n;
update public.players p set
  playing_role = sp.role, batting_style = sp.bat_style,
  bowling_style = case sp.btype
    when 'right_arm_fast' then 'Right-arm fast' when 'right_arm_medium' then 'Right-arm medium'
    when 'left_arm_fast' then 'Left-arm fast' when 'left_arm_medium' then 'Left-arm medium'
    when 'right_arm_off_spin' then 'Right-arm off spin' when 'right_arm_leg_spin' then 'Right-arm leg spin'
    when 'left_arm_orthodox' then 'Left-arm orthodox' when 'left_arm_chinaman' then 'Left-arm wrist spin' end
  from sp where sp.id = p.id;

-- ── Opposition squads: 15 named players per opponent ───────────────────────
-- i 1-7 batters, 8-9 all-rounders, 10-15 bowlers; i = 4 keeps wicket.
create temp table sp_osq (opp_id uuid, i int, name text, bat real, bowl real, btype text, primary key (opp_id, i)) on commit drop;
insert into sp_osq
select o.opp_id, i,
       -- 90 distinct first name + surname pairs (j = 0..89) across the six opponents.
       (array['Andre','Bongani','Brendan','Carl','Chris','Clinton','Darren','Eugene','Francois','Gareth','Gerhard','Imtiaz',
              'Jacques','Jarryd','Johan','Keenan','Kyle','Lebo','Mandla','Marius','Neil','Nico','Pieter','Reza','Riaan','Siya',
              'Stefan','Themba','Warren','Xolani'])[1 + (o.k * 15 + i - 1) % 30] || ' ' ||
       (array['Abrahams','Bezuidenhout','Bosman','Cele','Claassen','Daniels','Dlamini','Engelbrecht','Ferreira','Gouws','Hendricks',
              'Jansen','Khumalo','Lombard','Marais','Mokoena','Moodley','Ngcobo','Steenkamp','Oosthuizen','Padayachee','Pienaar',
              'Rossouw','Schoeman','Smit','Swart','Theron','Vermeulen','Visser','Zulu'])
         [1 + ((o.k * 15 + i - 1) * 7 + (o.k * 15 + i - 1) / 30) % 30],
       case when i <= 7 then .45 + random() * .35 when i <= 9 then .4 + random() * .25 else .18 + random() * .2 end,
       case when i <= 7 then random() * .25 when i <= 9 then .45 + random() * .2 else .5 + random() * .28 end,
       (array['right_arm_fast','right_arm_medium','left_arm_fast','left_arm_medium','right_arm_off_spin','right_arm_leg_spin',
              'left_arm_orthodox','right_arm_medium'])[1 + ((o.k + i) % 8)]
  from (select opp_id, row_number() over (order by short) - 1 as k from sp_opp) o, generate_series(1, 15) i;
insert into sp_osq
select o.opp_id, i,
       (array['Aidan','Ben','Cameron','Daniyaal','Ethan','Gabriel','Hamza','Isaac','Jordan','Keegan','Liam','Mason','Nathan','Owen','Reece',
              'Sam','Tumelo','Junaid','Wian','Yaseen','Zane','Kai','Lutho','Mihlali','Brandon','Ross','Tyler','Jared','Seth','Uzair'])
         [1 + (o.k * 15 + i - 16) % 30] || ' ' ||
       (array['Adonis','Barnard','Carelse','Dube','Esterhuizen','February','Groenewald','Harris','Isaacs','Jordaan','Kemp','Lategan',
              'Mabaso','Nortje','Olckers','Prinsloo','Qwabe','Roux','Solomon','Terblanche','Uys','Viljoen','Willemse','Xaba','Yende',
              'Zwane','Bekker','Cronje','Dreyer','Ebrahim'])
         [1 + ((o.k * 15 + i - 16) * 7 + (o.k * 15 + i - 16) / 30) % 30],
       case when i <= 22 then .30 + ((o.k * 7 + i * 13) % 20) / 50.0 when i <= 24 then .28 + ((o.k + i * 3) % 10) / 40.0
            else .15 + ((o.k + i) % 8) / 40.0 end,
       case when i <= 22 then ((o.k + i * 5) % 10) / 45.0 when i <= 24 then .38 + ((o.k + i) % 8) / 40.0
            else .40 + ((o.k * 5 + i * 11) % 20) / 60.0 end,
       (array['right_arm_fast','right_arm_medium','left_arm_fast','left_arm_medium','right_arm_off_spin','right_arm_leg_spin',
              'left_arm_orthodox','right_arm_medium'])[1 + ((o.k + i) % 8)]
  from (select opp_id, row_number() over (order by short) - 1 as k from sp_opp) o, generate_series(16, 30) i;

-- ── Fixtures ────────────────────────────────────────────────────────────────
create temp table sp_fx (k serial primary key, season text, comp text, opp text, our_side public.team_side,
                         match_date timestamptz, label text, squad text not null default 'senior') on commit drop;
insert into sp_fx (season, comp, opp, our_side, match_date, label) values
  ('2025/26', 'Premier T20 League', 'Edenvale', 'home', '2025-10-04 13:00+02', null),
  ('2025/26', 'Premier T20 League', 'Primrose',  'away', '2025-10-11 13:00+02', null),
  ('2025/26', 'Presidents'' Cup', 'Alberton',  'home', '2025-10-25 10:00+02', 'Round 1'),
  ('2025/26', 'Premier T20 League', 'Kensington', 'home', '2025-11-08 13:00+02', null),
  ('2025/26', 'Premier T20 League', 'Kempton Park', 'away', '2025-11-22 13:00+02', null),
  ('2025/26', 'Presidents'' Cup', 'Boksburg',  'away', '2025-11-29 10:00+02', 'Quarter-final'),
  ('2025/26', 'Premier T20 League', 'Alberton',  'home', '2026-01-17 13:00+02', null),
  ('2025/26', 'Premier T20 League', 'Boksburg',  'home', '2026-01-31 13:00+02', null),
  ('2025/26', 'Presidents'' Cup', 'Edenvale', 'home', '2026-02-07 10:00+02', 'Semi-final'),
  ('2025/26', 'Premier T20 League', 'Edenvale', 'away', '2026-02-21 13:00+02', null),
  ('2025/26', 'Presidents'' Cup', 'Kensington', 'away', '2026-03-07 10:00+02', 'Final'),
  ('2025/26', 'Premier T20 League', 'Primrose',  'home', '2026-03-14 13:00+02', null),
  ('2026/27', 'Premier T20 League', 'Edenvale', 'home', '2026-09-12 13:00+02', null),
  ('2026/27', 'Premier T20 League', 'Kensington', 'away', '2026-09-19 13:00+02', null),
  ('2026/27', 'Premier T20 League', 'Primrose',  'home', '2026-09-26 13:00+02', null),
  ('2026/27', 'Premier T20 League', 'Boksburg',  'away', '2026-10-03 13:00+02', null),
  ('2026/27', 'Presidents'' Cup', 'Kempton Park', 'home', '2026-10-10 10:00+02', 'Round 1'),
  ('2026/27', 'Premier T20 League', 'Alberton',  'home', '2026-10-17 13:00+02', null),
  ('2026/27', 'Premier T20 League', 'Edenvale', 'away', '2026-10-24 13:00+02', null),
  ('2026/27', 'Presidents'' Cup', 'Primrose',  'away', '2026-10-31 10:00+02', 'Quarter-final'),
  ('2026/27', 'Premier T20 League', 'Kensington', 'home', '2026-11-07 13:00+02', null),
  ('2026/27', 'Premier T20 League', 'Kempton Park', 'away', '2026-11-14 13:00+02', null),
  ('2026/27', 'Presidents'' Cup', 'Boksburg',  'home', '2026-11-21 10:00+02', 'Semi-final'),
  ('2026/27', 'Premier T20 League', 'Alberton',  'away', '2026-11-22 13:00+02', null),
  ('2026/27', 'Premier T20 League', 'Edenvale',  'home', '2026-11-28 13:00+02', null);
insert into sp_fx (season, comp, opp, our_side, match_date, label, squad) values
  ('2025/26', 'Under-15 League', 'Kensington',   'away', '2025-10-11 09:00+02', null, 'junior'),
  ('2025/26', 'Under-15 League', 'Primrose',     'home', '2025-10-25 08:30+02', null, 'junior'),
  ('2025/26', 'Under-15 League', 'Boksburg',     'away', '2025-11-15 09:00+02', null, 'junior'),
  ('2025/26', 'Under-15 League', 'Edenvale',     'home', '2026-01-24 09:00+02', null, 'junior'),
  ('2025/26', 'Under-15 League', 'Alberton',     'away', '2026-02-14 09:00+02', null, 'junior'),
  ('2025/26', 'Under-15 League', 'Kempton Park', 'home', '2026-03-07 08:30+02', null, 'junior'),
  ('2026/27', 'Under-15 League', 'Primrose',     'away', '2026-09-12 09:00+02', null, 'junior'),
  ('2026/27', 'Under-15 League', 'Edenvale',     'home', '2026-09-19 09:00+02', null, 'junior'),
  ('2026/27', 'Under-15 League', 'Alberton',     'home', '2026-10-03 09:00+02', null, 'junior'),
  ('2026/27', 'Under-15 League', 'Kensington',   'away', '2026-10-17 09:00+02', null, 'junior'),
  ('2026/27', 'Under-15 League', 'Kempton Park', 'home', '2026-10-24 09:00+02', null, 'junior'),
  ('2026/27', 'Under-15 League', 'Boksburg',     'away', '2026-11-07 09:00+02', null, 'junior'),
  ('2026/27', 'Under-15 League', 'Primrose',     'home', '2026-11-14 09:00+02', null, 'junior'),
  ('2026/27', 'Under-15 League', 'Edenvale',     'away', '2026-11-28 09:00+02', null, 'junior');

-- ── Helpers (temporary; dropped at the end of the session) ─────────────────
create function pg_temp.pick(opts text[], weights real[]) returns text language plpgsql volatile as $$
declare
  total real := 0;
  x real;
  i int;
begin
  for i in 1 .. cardinality(weights) loop total := total + weights[i]; end loop;
  x := random() * total;
  for i in 1 .. cardinality(weights) loop
    x := x - weights[i];
    if x <= 0 then return opts[i]; end if;
  end loop;
  return opts[cardinality(opts)];
end;
$$;

-- Professional-mode annotation for a delivery the batter played.
create function pg_temp.annotation(runs int, out_how text, btype text) returns jsonb language plpgsql volatile as $$
declare
  shot text;
  angle real;
  dist real;
  a jsonb;
begin
  shot := case
    when out_how is not null then pg_temp.pick(array['drive','cut','pull','sweep','glance','block','slog'], array[3,1,2,1,1,2,2]::real[])
    when runs = 0 then pg_temp.pick(array['block','leave','drive','cut','pull'], array[5,3,2,1,1]::real[])
    when runs = 6 then pg_temp.pick(array['slog','pull','drive','sweep'], array[4,3,3,1]::real[])
    when runs = 4 then pg_temp.pick(array['drive','cut','pull','sweep','glance','ramp'], array[4,3,3,1,1,0.3]::real[])
    else pg_temp.pick(array['drive','glance','cut','pull','sweep','block'], array[3,3,2,2,1,1]::real[]) end;
  a := jsonb_build_object(
    'bowling_type', btype,
    'shot_type', shot,
    'pitch_length', pg_temp.pick(array['good_length','full','short','yorker','bouncer','full_toss'], array[40,22,18,8,6,6]::real[]),
    'pitch_line', pg_temp.pick(array['off_stump','outside_off','middle','leg_stump','outside_leg','wide_outside_off'], array[30,30,15,12,8,5]::real[]),
    'execution_quality', case when runs >= 4 then pg_temp.pick(array['excellent','good','poor'], array[45,50,5]::real[])
                              when out_how is not null then pg_temp.pick(array['good','poor'], array[30,70]::real[])
                              else pg_temp.pick(array['excellent','good','poor'], array[10,65,25]::real[]) end,
    'decision_quality', case when out_how is not null then pg_temp.pick(array['good','poor'], array[40,60]::real[])
                             else pg_temp.pick(array['good','poor'], array[88,12]::real[]) end);
  if runs > 0 then
    -- Off side (negative x for a right-hander) a little more often than leg side.
    angle := case when random() < .55 then pi() / 2 + random() * pi() else -pi() / 2 + random() * pi() end;
    dist := case when runs = 6 then .95 + random() * .05 when runs = 4 then .86 + random() * .12
                 when runs = 1 then .22 + random() * .3 else .5 + random() * .3 end;
    a := a || jsonb_build_object('wagon_x', round((dist * cos(angle))::numeric, 3), 'wagon_y', round((dist * sin(angle))::numeric, 3));
  end if;
  return a;
end;
$$;

-- ── Play the season ────────────────────────────────────────────────────────
do $season$
declare
  scorer_id constant uuid := '00000000-0000-4000-8000-000000000003';
  coach_id constant uuid := '00000000-0000-4000-8000-000000000002';
  fx record;
  o record;
  mid uuid;
  sess uuid;
  win uuid;
  comp public.competitions;
  pro boolean;
  overs int;
  maxo int;
  picks int[];
  kp int;
  cap int;
  opicks int[];
  ours jsonb;
  theirs jsonb;
  toss_w public.team_side;
  toss_d public.toss_decision;
  bat_first public.team_side;
  bat_side public.team_side;
  fld_side public.team_side;
  bb uuid[]; bs real[];                 -- batting side by batting order: match_player ids, skill
  ff uuid[]; fs real[]; ft text[];      -- fielding side by bowling skill: ids, skill, bowling type
  keeper uuid;
  pool int[];
  ob int[];
  inn uuid;
  seq int;
  legal int;
  wk int;
  runs int;
  target int;
  si int; nsi int; nxt int;             -- indices into bb
  cur int; prev int;                    -- indices into ff
  tmp int;
  fh boolean;
  b real; w real; agg real; pw real; x real;
  ball jsonb;
  ext text; ext_runs int; bat_runs int; out_how text; out_idx int; fielder uuid;
  physical int;
  i int; n int;
  why text;
  junior boolean;
  juniors_seeded boolean := false;
  off int;
begin
  for fx in select f.*, so.opp_id, so.ground_id, s.id as season_id
              from sp_fx f join sp_opp so on so.short = f.opp join public.seasons s on s.name = f.season
             order by f.squad = 'junior', f.match_date loop
    junior := fx.squad = 'junior';
    off := case when junior then 15 else 0 end;
    if junior and not juniors_seeded then
      perform setseed(0.15);  -- the U15s draw from their own sequence, after every senior match
      juniors_seeded := true;
    end if;
    select * into comp from public.competitions c where c.season_id = fx.season_id and c.name = fx.comp;
    pro := fx.season = '2026/27' and not junior;
    overs := comp.overs_per_innings;
    maxo := coalesce(comp.max_overs_per_bowler, 4);
    mid := gen_random_uuid();
    sess := gen_random_uuid();

    -- Our XI: a keeper, five front-line bowlers, then the rest by availability.
    if junior then
      kp := case when random() < .85 then 30 else 34 end;
      picks := array[kp];
      picks := picks || array(select sp.n from sp where 'junior' = any (sp.sq) and sp.bowl >= .5 and sp.n <> all (picks)
                               order by sp.javail + sp.bowl * .3 + random() * .6 desc limit 5);
      picks := picks || array(select sp.n from sp where 'junior' = any (sp.sq) and sp.n <> all (picks) and not sp.keeper
                               order by sp.javail + random() * .6 desc limit 11 - cardinality(picks));
      cap := case when 13 = any (picks) then 13 else (select sp.n from sp where sp.n = any (picks) order by sp.bat desc limit 1) end;
    else
      kp := case when random() < .85 then 2 else 17 end;
      picks := array[kp];
      picks := picks || array(select sp.n from sp where 'senior' = any (sp.sq) and sp.bowl >= .5 and sp.n <> all (picks)
                               order by sp.avail + sp.bowl * .3 + random() * .6 desc limit 5);
      picks := picks || array(select sp.n from sp where 'senior' = any (sp.sq) and sp.n <> all (picks) and not sp.keeper
                               order by sp.avail + random() * .6 desc limit 11 - cardinality(picks));
      cap := case when 1 = any (picks) then 1 else (select sp.n from sp where sp.n = any (picks) order by sp.bat desc limit 1) end;
    end if;
    select jsonb_build_object('short_side', false, 'players', jsonb_agg(jsonb_build_object(
             'player_id', q.id, 'is_captain', q.n = cap, 'is_keeper', q.n = kp, 'batting_order', q.ord) order by q.ord))
      into ours
      from (select sp.n, sp.id, row_number() over (order by sp.bat + random() * .12 desc) as ord
              from sp where sp.n = any (picks)) q;

    -- Their XI: the keeper, six batters / all-rounders, four bowlers.
    opicks := array[4 + off]
      || array(select s.i from sp_osq s where s.opp_id = fx.opp_id and s.i between 1 + off and 9 + off and s.i <> 4 + off
                order by random() limit 6)
      || array(select s.i from sp_osq s where s.opp_id = fx.opp_id and s.i between 10 + off and 15 + off order by random() limit 4);
    select jsonb_build_object('short_side', false, 'players', jsonb_agg(jsonb_build_object(
             'name', q.name, 'is_captain', q.ord = 1, 'is_keeper', q.i = 4 + off, 'batting_order', q.ord) order by q.ord))
      into theirs
      from (select s.i, s.name, row_number() over (order by s.bat + random() * .12 desc) as ord
              from sp_osq s where s.opp_id = fx.opp_id and s.i = any (opicks)) q;

    -- Availability window (deadline two days out), responses and the announced, confirmed selection.
    if fx.season = '2026/27' then
      insert into public.availability_windows (season_id, title, starts_on, ends_on, deadline, created_by)
      values (fx.season_id, format('%svs %s, %s', case when junior then 'U15 ' else '' end, (select canonical_name from public.opponents where id = fx.opp_id),
                                   to_char(fx.match_date at time zone 'Africa/Johannesburg', 'FMDD Mon')),
              (fx.match_date at time zone 'Africa/Johannesburg')::date, (fx.match_date at time zone 'Africa/Johannesburg')::date,
              fx.match_date - interval '2 days', coach_id)
      returning id into win;
      insert into public.player_availability (window_id, player_id, status, note, submitted_at)
      select win, sp.id,
             case when sp.n = any (picks) then 'available' else r.status end,
             case when sp.n <> all (picks) and r.status = 'unavailable' and random() < .4
                  then case when junior then (array['Away for the weekend','School sport','Family function','Injured','Exams'])[1 + floor(random() * 5)::int]
                            else (array['Away for the weekend','Work commitments','Family function','Injured','Exams'])[1 + floor(random() * 5)::int] end end,
             fx.match_date - interval '5 days' + random() * interval '60 hours'
        from (select * from sp where fx.squad = any (sp.sq) order by sp.n) sp
        cross join lateral (select pg_temp.pick(array['available','unavailable','tentative','none'],
                                                array[a.av * 30, (1 - a.av) * 60 + 8, 10, 12]::real[]) as status
                              from (select case when junior then sp.javail else sp.avail end as av) a) r
       where sp.n = any (picks) or r.status <> 'none';
    end if;

    insert into public.matches (id, season_id, competition_id, opponent_id, ground_id, match_date, our_team_side,
                                xi_size, max_overs_per_bowler, scoring_mode, availability_window_id)
    values (mid, fx.season_id, comp.id, fx.opp_id,
            case fx.our_side when 'home' then (select id from public.grounds where name = 'Bedfordview Oval') else fx.ground_id end,
            fx.match_date, fx.our_side, 11, maxo, case when pro then 'professional' else 'club' end, win);
    win := null;

    insert into public.selections (match_id, player_id, status, position, role, announced_at, confirmed_at, selected_by)
    select mid, (e ->> 'player_id')::uuid, 'confirmed', (e ->> 'batting_order')::int, 'player',
           fx.match_date - interval '2 days', fx.match_date - interval '2 days' + random() * interval '30 hours', coach_id
      from jsonb_array_elements(ours -> 'players') e
     where fx.season = '2026/27';
    if fx.season = '2026/27' and random() < .35 then
      -- Someone picked and then pulled out (counts against reliability).
      insert into public.selections (match_id, player_id, status, role, announced_at, withdrawn_at, withdrawn_reason,
                                     withdrawal_kind, selected_by)
      select mid, sp.id, 'withdrawn', 'player', fx.match_date - interval '2 days', fx.match_date - interval '1 day',
             'Something came up', 'player', coach_id
        from sp where fx.squad = any (sp.sq) and sp.n <> all (picks) and not sp.keeper
                  and case when junior then sp.javail else sp.avail end < .8 order by random() limit 1;
    end if;

    toss_w := (case when random() < .5 then 'home' else 'away' end)::public.team_side;
    toss_d := (case when random() < .6 then 'bat' else 'field' end)::public.toss_decision;
    bat_first := case when toss_d = 'bat' then toss_w
                      else (case toss_w when 'home' then 'away' else 'home' end)::public.team_side end;

    -- The scorer persona, as PostgREST would present it.
    perform set_config('request.jwt.claims', jsonb_build_object('sub', scorer_id, 'email', 'scorer@local.test',
      'role', 'authenticated', 'aal', 'aal1')::text, true);
    perform set_config('request.jwt.claim.sub', scorer_id::text, true);
    set local role authenticated;
    perform public.acquire_scoring_lock(mid, sess);
    perform public.start_match(mid,
      case fx.our_side when 'home' then ours else theirs end,
      case fx.our_side when 'home' then theirs else ours end,
      toss_w, toss_d);
    reset role;

    target := null;
    for n in 1 .. 2 loop
      bat_side := case n when 1 then bat_first else (case bat_first when 'home' then 'away' else 'home' end)::public.team_side end;
      fld_side := (case bat_side when 'home' then 'away' else 'home' end)::public.team_side;

      select array_agg(mp.id order by mp.batting_order), array_agg(coalesce(sp.bat, os.bat) order by mp.batting_order)
        into bb, bs
        from public.match_players mp
        left join sp on sp.id = mp.player_id
        left join sp_osq os on os.opp_id = fx.opp_id and os.name = mp.display_name
       where mp.match_id = mid and mp.side = bat_side and not mp.is_substitute;
      select array_agg(q.id order by q.skill desc), array_agg(q.skill order by q.skill desc), array_agg(q.btype order by q.skill desc)
        into ff, fs, ft
        from (select mp.id, coalesce(sp.bowl, os.bowl) as skill,
                     coalesce(sp.btype, os.btype, 'right_arm_medium') as btype
                from public.match_players mp
                left join sp on sp.id = mp.player_id
                left join sp_osq os on os.opp_id = fx.opp_id and os.name = mp.display_name
               where mp.match_id = mid and mp.side = fld_side and not mp.is_substitute) q;
      select mp.id into keeper from public.match_players mp where mp.match_id = mid and mp.side = fld_side and mp.is_keeper;

      pool := '{}';
      for i in 1 .. cardinality(ff) loop
        if ff[i] <> keeper and cardinality(pool) < 6 then pool := pool || i; end if;
      end loop;
      ob := array_fill(0, array[cardinality(ff)]);

      si := 1; nsi := 2; nxt := 3;
      legal := 0; wk := 0; runs := 0; seq := 1; fh := false;
      cur := pool[1]; prev := null;

      set local role authenticated;
      inn := public.start_innings(mid, n, bb[1], bb[2], ff[cur]);
      reset role;

      while legal < overs * 6 and wk < 10 and (target is null or runs < target) loop
        -- New over: not the last over's bowler, under the limit; the best bowlers bowl most.
        if legal % 6 = 0 and (seq = 1 or prev = cur) then
          if seq > 1 then
            select p into cur from unnest(pool) p
             where p is distinct from prev and ob[p] < maxo
             order by fs[p] + random() * .45 + (maxo - ob[p]) * .02 desc limit 1;
            if cur is null or cur = prev then
              select p into cur from generate_series(1, cardinality(ff)) p
               where p is distinct from prev and ob[p] < maxo and ff[p] <> keeper
               order by fs[p] desc limit 1;
            end if;
          end if;
          ob[cur] := ob[cur] + 1;
        end if;

        b := bs[si];
        w := fs[cur];
        agg := case when overs <= 20 then 1.0 else .8 end;
        if legal >= overs * 6 * .8 then agg := agg * 1.3; end if;
        if target is not null and (overs * 6 - legal) > 0
           and (target - runs)::real / (overs * 6 - legal) > 1.6 then agg := agg * 1.2; end if;

        ext := null; ext_runs := 0; bat_runs := 0; out_how := null; out_idx := null; fielder := null;
        x := random();
        if x < .03 then
          ext := 'wide'; ext_runs := case when random() < .04 then 5 else 1 end;
        elsif x < .04 then
          ext := 'no_ball'; ext_runs := 1;
          bat_runs := (array[0,0,0,1,1,2,4,6])[1 + floor(random() * 8)::int];
        elsif x < .05 then
          ext := 'leg_bye'; ext_runs := case when random() < .15 then 4 else 1 end;
        elsif x < .056 then
          ext := 'bye'; ext_runs := case when random() < .2 then 4 else 1 end;
        else
          pw := case when fh then 0 else .062 * (1.5 - b) * (.6 + w * .8) * agg end;
          x := random();
          if x < pw then
            out_how := pg_temp.pick(array['caught','bowled','lbw','run_out','stumped','hit_wicket'],
              array[50, 20, 14, 8, case when ft[cur] ~ 'spin|orthodox|chinaman' then 9 else 0 end, 1]::real[]);
            out_idx := case when out_how = 'run_out' and random() < .45 then nsi else si end;
            fielder := case out_how
              when 'caught' then case when random() < .25 then keeper when random() < .1 then ff[cur]
                                      else ff[1 + floor(random() * cardinality(ff))::int] end
              when 'run_out' then ff[1 + floor(random() * cardinality(ff))::int]
              when 'stumped' then keeper end;
          else
            x := random();
            bat_runs := case
              when x < .03 * agg * (.4 + b * 1.2) then 6
              when x < .03 * agg * (.4 + b * 1.2) + .10 * agg * (.5 + b) then 4
              when x < .03 * agg * (.4 + b * 1.2) + .10 * agg * (.5 + b) + .01 then 3
              when x < .03 * agg * (.4 + b * 1.2) + .10 * agg * (.5 + b) + .08 then 2
              when x < .03 * agg * (.4 + b * 1.2) + .10 * agg * (.5 + b) + .08 + .34 * (.8 + agg * .2) then 1
              else 0 end;
          end if;
        end if;

        ball := jsonb_build_object('id', gen_random_uuid(), 'innings_id', inn,
          'batter_id', bb[si], 'non_striker_id', bb[nsi], 'bowler_id', ff[cur],
          'runs_off_bat', bat_runs, 'extras_type', ext, 'extras_runs', ext_runs,
          'is_boundary_four', bat_runs = 4, 'is_boundary_six', bat_runs = 6);
        if ext = 'no_ball' and bat_runs > 0 then ball := ball || '{"noball_runs_type":"bat"}'; end if;
        if out_how is not null then
          ball := ball || jsonb_build_object('dismissal_type', out_how, 'dismissed_player_id', bb[out_idx]);
          if fielder is not null then ball := ball || jsonb_build_object('fielder_id', fielder); end if;
        end if;
        if pro and (ext is null or ext = 'no_ball') then
          ball := ball || pg_temp.annotation(bat_runs, out_how, ft[cur]);
        end if;

        set local role authenticated;
        perform public.record_ball(ball, seq, sess);
        reset role;
        seq := seq + 1;

        runs := runs + bat_runs + ext_runs;
        fh := coalesce(ext = 'no_ball' or (fh and ext = 'wide'), false);  -- a free hit carries over a wide
        physical := case when ext in ('wide', 'no_ball') then bat_runs + ext_runs - 1 else bat_runs + ext_runs end;
        if bat_runs in (4, 6) or ext_runs in (4, 5) then physical := 0; end if;
        if physical % 2 = 1 then tmp := si; si := nsi; nsi := tmp; end if;
        if out_how is not null then
          wk := wk + 1;
          if wk < 10 then
            if out_idx = si then si := nxt; else nsi := nxt; end if;
            nxt := nxt + 1;
          end if;
        end if;
        if ext is null or ext not in ('wide', 'no_ball') then
          legal := legal + 1;
          if legal % 6 = 0 then
            tmp := si; si := nsi; nsi := tmp;
            prev := cur;
          end if;
        end if;
      end loop;

      why := case when wk >= 10 then 'All out' when target is not null and runs >= target then 'Target reached'
                  else 'Overs complete' end;
      set local role authenticated;
      perform public.end_innings(inn, why, sess);
      reset role;
      target := runs + 1;
    end loop;

    set local role authenticated;
    perform public.complete_match(mid, sess);
    reset role;
    -- Back to the seed's own identity for the next fixture's direct inserts.
    perform set_config('request.jwt.claims', '', true);
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('app.source', 'seed-season', true);
  end loop;
end;
$season$;

-- ── Memberships: last season (expired) and this season ─────────────────────
insert into public.memberships (user_id, player_id, tier, status, valid_from, valid_until)
select p.user_id, sp.id, case when p.is_junior then 'junior' else 'senior' end, 'expired',
       timestamptz '2025-09-01 00:00+02', timestamptz '2026-08-31 23:59+02'
  from sp join public.players p on p.id = sp.id where sp.n <= 14;
insert into public.memberships (user_id, player_id, tier, status, valid_from, valid_until)
select p.user_id, sp.id, case when p.is_junior then 'junior' else 'senior' end, 'active',
       timestamptz '2026-09-01 00:00+02', timestamptz '2027-08-31 23:59+02'
  from sp join public.players p on p.id = sp.id where sp.n not in (12, 22, 24);

-- ── News: a report for every 2026/27 match, plus club news ─────────────────
-- Per match: both innings' scores and our best batter and bowler, then a write-up from them.
create temp table sp_rep on commit drop as
select m.id as match_id, m.match_date, m.result_type, m.margin_runs, m.margin_wickets, m.our_team_side,
       o.canonical_name as opp, o.short_name || case when c.category = 'junior' then ' U15' else '' end as opp_short,
       case when c.category = 'junior' then 'Bedfordview U15' else 'Bedfordview' end as team, c.category = 'junior' as junior,
       g.name as ground, c.name as comp, f.label as round,
       i1.batting_side = m.our_team_side as we_batted_first,
       i1.total_runs as r1, i1.wickets as w1, i1.legal_balls as b1,
       i2.total_runs as r2, i2.wickets as w2, i2.legal_balls as b2, m.overs_per_innings as ov,
       tb.player_name as bat_name, tb.runs as bat_runs, tb.balls_faced as bat_balls, tb.fours, tb.sixes, tb.not_out,
       tw.player_name as bowl_name, tw.wickets as bowl_w, tw.runs_conceded as bowl_r,
       tb2.player_name as opp_bat, tb2.runs as opp_bat_runs
  from public.matches m
  join public.opponents o on o.id = m.opponent_id
  join public.competitions c on c.id = m.competition_id
  left join public.grounds g on g.id = m.ground_id
  left join sp_fx f on f.match_date = m.match_date
  join public.live_match_state i1 on i1.match_id = m.id and i1.innings_number = 1
  join public.live_match_state i2 on i2.match_id = m.id and i2.innings_number = 2
  cross join lateral (select bs.player_name, bs.runs, bs.balls_faced, bs.fours, bs.sixes, bs.not_out from public.batting_scorecard bs
                       where bs.match_id = m.id and bs.side = m.our_team_side order by bs.runs desc, bs.balls_faced limit 1) tb
  cross join lateral (select bw.player_name, bw.wickets, bw.runs_conceded from public.bowling_scorecard bw
                       where bw.match_id = m.id and bw.side = m.our_team_side order by bw.wickets desc, bw.runs_conceded limit 1) tw
  cross join lateral (select bs.player_name, bs.runs from public.batting_scorecard bs
                       where bs.match_id = m.id and bs.side <> m.our_team_side order by bs.runs desc limit 1) tb2
 where m.status = 'completed' and m.season_id = (select id from public.seasons where name = '2026/27');

create function pg_temp.score(r int, w int) returns text language sql immutable as
  $$ select case when w >= 10 then r::text else r || '/' || w end $$;
create function pg_temp.overs(b int) returns text language sql immutable as
  $$ select case when b % 6 = 0 then (b / 6)::text else (b / 6) || '.' || (b % 6) end $$;
create function pg_temp.margin(runs int, wkts int) returns text language sql immutable as
  $$ select case when runs is not null then runs || ' run' || case when runs = 1 then '' else 's' end
                 else wkts || ' wicket' || case when wkts = 1 then '' else 's' end end $$;

insert into public.articles (slug, title, excerpt, content_html, category, published_at, author_id, match_id, meta_description)
select slug, title, excerpt, html, case when junior then 'junior_section' else 'match_report' end, match_date + interval '1 day 2 hours', '00000000-0000-4000-8000-000000000001',
       match_id, left(excerpt, 300)
  from (
    select r.match_id, r.match_date, r.junior,
           'bcc-v-' || regexp_replace(lower(r.opp_short), '[^a-z0-9]+', '-', 'g') || '-' || to_char(r.match_date, 'YYYY-MM-DD') as slug,
           case r.result_type
             when 'win' then (array[r.team || ' beat ', r.team || ' see off ', 'Win for ' || r.team || ' against '])[1 + (extract(day from r.match_date)::int % 3)]
                             || r.opp_short || coalesce(case r.round when 'Round 1' then ' in the first round' else ' in the ' || lower(r.round) end, '')
             when 'loss' then (array[case when r.junior then r.team || ' lose to ' else 'Defeat to ' end, r.team || ' fall short against ', 'Tough day against '])[1 + (extract(day from r.match_date)::int % 3)]
                             || r.opp_short || coalesce(case r.round when 'Round 1' then ' in the first round' else ' in the ' || lower(r.round) end, '')
             else 'Honours even with ' || r.opp_short end as title,
           r.bat_name || ' made ' || r.bat_runs || case when r.not_out then '*' else '' end
             || case when r.bowl_name = r.bat_name then ' and took ' else ' and ' || r.bowl_name || ' took ' end
             || r.bowl_w || '/' || r.bowl_r || case r.result_type
               when 'win' then ' as ' || r.team || ' won by ' || pg_temp.margin(r.margin_runs, r.margin_wickets) || '.'
               when 'loss' then ', but ' || r.opp_short || ' won by ' || pg_temp.margin(r.margin_runs, r.margin_wickets) || '.'
               else ' in a tied match.' end as excerpt,
           '<p>' || case when r.we_batted_first
               then 'Batting first at ' || r.ground || ', ' || r.team || ' made ' || pg_temp.score(r.r1, r.w1) || ' in '
                    || pg_temp.overs(r.b1) || ' overs. ' || r.opp_short || ' replied with ' || pg_temp.score(r.r2, r.w2)
                    || case when r.w2 >= 10 then ', bowled out in ' || pg_temp.overs(r.b2) || ' overs'
                            when r.r2 > r.r1 then ', getting home in ' || pg_temp.overs(r.b2) || ' overs'
                            else ' from their ' || r.ov || ' overs' end || '.'
               else r.opp_short || ' chose to bat at ' || r.ground || ' and made ' || pg_temp.score(r.r1, r.w1) || ' in '
                    || pg_temp.overs(r.b1) || ' overs. ' || r.team || ' ' || case
                      when r.r2 > r.r1 then 'chased it down, reaching ' || pg_temp.score(r.r2, r.w2) || ' with '
                           || (r.ov * 6 - r.b2) || ' balls to spare'
                      when r.w2 >= 10 then 'were bowled out for ' || r.r2 || ' in ' || pg_temp.overs(r.b2) || ' overs'
                      else 'finished on ' || pg_temp.score(r.r2, r.w2) || ' from their ' || r.ov || ' overs' end || '.' end
           || '</p><p>' || r.bat_name || ' top-scored with ' || r.bat_runs || case when r.not_out then ' not out' else '' end
           || ' off ' || r.bat_balls || ' balls' || case when r.fours + r.sixes > 0 then ' (' || r.fours || case when r.fours = 1 then ' four, ' else ' fours, ' end
              || r.sixes || case when r.sixes = 1 then ' six)' else ' sixes)' end else '' end
           || '. With the ball, ' || r.bowl_name || ' was the pick of the attack with ' || r.bowl_w || ' for ' || r.bowl_r || '. '
           || 'For ' || r.opp_short || ', ' || r.opp_bat || ' made ' || r.opp_bat_runs || '.</p>'
           || case when r.round is not null and r.result_type = 'win' and r.round <> 'Final'
                   then '<p>The result takes ' || r.team || ' through to the next round of the ' || r.comp || '.</p>'
                   when r.round is not null and r.result_type = 'loss' then '<p>That ends our ' || r.comp || ' run for the season.</p>'
                   else '<p>Thanks to everyone who came down to the ground to support.</p>' end
           || '<p>The full scorecard is on the results page.</p>' as html
      from sp_rep r) q;

insert into public.articles (slug, title, excerpt, content_html, category, published_at, author_id) values
  ('season-launch-2026-27', 'Season 2026/27 gets under way',
   'Pre-season nets, the league fixtures and the Presidents'' Cup draw for the season ahead.',
   '<p>Pre-season nets are on Tuesday and Thursday evenings from 17:30 at Bedfordview Oval. Premier T20 League fixtures '
   || 'start on 12 September at home to Edenvale, and the Presidents'' Cup first round is in October.</p>'
   || '<p>Please mark your availability on the members'' dashboard each week so the selectors can plan.</p>',
   'club_news', timestamptz '2026-08-28 09:00+02', '00000000-0000-4000-8000-000000000001'),
  ('junior-holiday-clinic-2026', 'Junior holiday coaching clinic',
   'Three mornings of coaching for juniors aged 9 to 15 during the school holidays.',
   '<p>Our coaches are running a three-morning clinic for juniors during the school holidays, covering batting, bowling '
   || 'and fielding. Sessions run from 08:30 to 11:30. Bring a water bottle, a hat and sunscreen.</p>',
   'junior_section', timestamptz '2026-11-02 09:00+02', '00000000-0000-4000-8000-000000000001'),
  ('agm-notice-2026', 'Annual general meeting',
   'The AGM is at the clubhouse on Thursday 10 December at 19:00. All members welcome.',
   '<p>The annual general meeting takes place at the clubhouse on Thursday 10 December at 19:00. The agenda covers the '
   || 'chairman''s report, the treasurer''s report and committee elections.</p><p>Nominations for the committee close on 3 December.</p>',
   'announcement', timestamptz '2026-11-25 09:00+02', '00000000-0000-4000-8000-000000000001');

-- A few early replies for the upcoming fixture's availability.
insert into public.player_availability (window_id, player_id, status, note, submitted_at)
select m.availability_window_id, sp.id,
       (array['available','available','available','tentative','unavailable'])[1 + (sp.n % 5)],
       case when sp.n % 5 = 4 then 'Away that weekend' end,
       now() - (sp.n || ' hours')::interval
  from public.matches m cross join sp
 where m.status = 'upcoming' and m.availability_window_id is not null and sp.n in (2, 3, 4, 6, 8, 9, 11, 15, 16, 19);

-- ── Quiet the inbox: the overlay's notifications are history, and their emails are not sent ──
update public.notifications set read_at = now() where read_at is null and created_at = now();
delete from private.outbox where sent_at is null and created_at = now();

commit;

-- Summary
select s.name as season, count(*) filter (where m.status = 'completed') as completed,
       count(*) filter (where m.result_type = 'win') as won, count(*) filter (where m.result_type = 'loss') as lost,
       count(*) filter (where m.result_type = 'tie') as tied
  from public.matches m join public.seasons s on s.id = m.season_id
 group by s.name order by s.name;
