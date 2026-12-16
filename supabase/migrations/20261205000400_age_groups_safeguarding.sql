-- P4-15: age groups derived from date of birth, and safeguarding checks for the people who work with juniors.
--
-- AGE GROUPS. The club configures its bands (club_settings.age_bands, default the SA set U9..U19) and the cutoff rule
-- (age on the most recent 1 September on or before the season starts; month/day configurable). private.age_group() is the
-- single source of truth; the TS mirror is lib/age-groups.ts (parity-tested). A player's age group is
-- exposed ONLY through public.player_age_groups (no DOB, no age), readable wherever player_private is (self, guardian,
-- coach, admin); anon has no access. players.is_junior stays the stored flag (it drives junior_display, selection
-- eligibility and RLS); the view reports a mismatch with the DOB instead of silently flipping it.
--
-- SAFEGUARDING. public.safeguarding_checks is a register of vetting checks (police clearance, NRSO, Child Protection
-- Register, first aid, coaching accreditation) for accounts (coaches, any capability) and for volunteers without one.
-- Visible to admins and to the account the check is about; written only by admin RPCs. Status (valid / expiring <= 30
-- days / expired / missing) is computed, never stored. A daily cron reminds the person and the admins.

-- ══ Settings ═══════════════════════════════════════════════════════════════════════════════════════
create function private.valid_age_bands(b jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  e jsonb;
  prev int := 0;
  seen text[] := '{}'::text[];
begin
  if jsonb_typeof(b) <> 'array' or jsonb_array_length(b) not between 1 and 10 then
    return false;
  end if;
  for e in select x from jsonb_array_elements(b) x loop
    if jsonb_typeof(e) <> 'object' or (e - 'label' - 'under') <> '{}'::jsonb
       or jsonb_typeof(e -> 'label') <> 'string' or jsonb_typeof(e -> 'under') <> 'number' then
      return false;
    end if;
    if btrim(e ->> 'label') <> (e ->> 'label') or length(e ->> 'label') not between 1 and 12
       or lower(e ->> 'label') = 'senior' or lower(e ->> 'label') = any (seen) then
      return false;
    end if;
    if (e ->> 'under')::numeric % 1 <> 0 or (e ->> 'under')::numeric not between 2 and 30
       or (e ->> 'under')::int <= prev then
      return false;
    end if;
    prev := (e ->> 'under')::int;
    seen := seen || lower(e ->> 'label');
  end loop;
  return true;
end;
$$;
grant execute on function private.valid_age_bands(jsonb) to authenticated, service_role;

create function private.safeguarding_types()
returns text[]
language sql
immutable
set search_path = ''
as $$ select array['police_clearance','nrso','child_protection_register','first_aid','coaching_accreditation']::text[]; $$;
grant execute on function private.safeguarding_types() to authenticated, service_role;

alter table public.club_settings
  add column age_bands jsonb not null
    default '[{"label":"U9","under":9},{"label":"U11","under":11},{"label":"U13","under":13},{"label":"U15","under":15},{"label":"U17","under":17},{"label":"U19","under":19}]'
    constraint club_settings_age_bands_valid check (private.valid_age_bands(age_bands)),
  add column age_cutoff_month int not null default 9 check (age_cutoff_month between 1 and 12),
  add column age_cutoff_day int not null default 1 check (age_cutoff_day between 1 and 28),
  add column require_safeguarding_for_junior_coaching boolean not null default false,
  add column safeguarding_required_types text[] not null
    default array['police_clearance','nrso','child_protection_register']::text[]
    constraint club_settings_safeguarding_types_valid check (safeguarding_required_types <@ private.safeguarding_types());
comment on column public.club_settings.age_bands is
  'Age groups, ascending: [{"label":"U13","under":13}] = younger than 13 on the cutoff date. Older than the last band = Senior.';
comment on column public.club_settings.age_cutoff_month is 'Age is taken on this month/day (the latest one on or before the season start).';
-- New columns are not in the anon column grant: staff settings, not for visitors.

-- ══ Age group derivation ═══════════════════════════════════════════════════════════════════════════
-- Age in whole years on the cutoff date (a birthday ON the cutoff counts). A DOB after the cutoff is the youngest band.
-- Leap-day births turn a year older on 1 March in common years (PostgreSQL age()).
create function private.age_group(dob date, cutoff date, bands jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when dob is null or cutoff is null then null else
    coalesce((select x.b ->> 'label'
                from jsonb_array_elements(bands) with ordinality x(b, i)
               where date_part('year', age(cutoff, dob))::int < (x.b ->> 'under')::int
               order by x.i limit 1), 'Senior') end;
$$;

-- 0-based position of a label (Senior = number of bands = the oldest); null for an unknown label.
create function private.age_group_rank(label text, bands jsonb)
returns int
language sql
immutable
set search_path = ''
as $$
  select case when label = 'Senior' then jsonb_array_length(bands)
              else (select (x.i - 1)::int from jsonb_array_elements(bands) with ordinality x(b, i)
                     where x.b ->> 'label' = label) end;
$$;

-- The latest month/day on or before the season's start date.
create function private.age_cutoff(season_start date, m int, d int)
returns date
language sql
immutable
set search_path = ''
as $$
  select case when make_date(extract(year from season_start)::int, m, d) <= season_start
              then make_date(extract(year from season_start)::int, m, d)
              else make_date(extract(year from season_start)::int - 1, m, d) end;
$$;

-- Cutoff for the current season (the active one, else the latest; today's date when there is none).
create function private.current_age_cutoff()
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select private.age_cutoff(
    coalesce((select s.start_date from public.seasons s order by s.is_active desc, s.start_date desc limit 1), current_date),
    c.age_cutoff_month, c.age_cutoff_day)
    from public.club_settings c limit 1;
$$;
grant execute on function private.age_group(date, date, jsonb), private.age_group_rank(text, jsonb),
  private.age_cutoff(date, int, int), private.current_age_cutoff() to authenticated, service_role;

-- Age group per player, without the DOB. security_invoker: exactly the player_private rows the caller may read.
create view public.player_age_groups with (security_invoker = true) as
  select p.id as player_id,
         g.age_group,
         private.age_group_rank(g.age_group, c.age_bands) as age_group_rank,
         (g.age_group <> 'Senior') <> p.is_junior as flag_mismatch
    from public.players p
    join public.player_private pp on pp.player_id = p.id
   cross join (select s.age_bands from public.club_settings s limit 1) c
   cross join lateral (select private.age_group(pp.date_of_birth, private.current_age_cutoff(), c.age_bands) as age_group) g
   where pp.date_of_birth is not null;
revoke all on public.player_age_groups from public, anon;
grant select on public.player_age_groups to authenticated;

-- A competition may declare the age group it is for; the selection page warns about older players.
alter table public.competitions add column age_group text check (age_group is null or length(age_group) between 1 and 12);
comment on column public.competitions.age_group is
  'Optional band label from club_settings.age_bands (e.g. U13). Selection warns, never blocks, about older players.';
-- Checked when the value changes: a competition keeps a band later removed from the settings and stays editable.
create function private.competitions_age_group_valid()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.age_group is not distinct from old.age_group then
    return new;
  end if;
  if new.age_group is not null and not exists (
       select 1 from public.club_settings s, jsonb_array_elements(s.age_bands) b where b ->> 'label' = new.age_group) then
    raise exception using errcode = 'P0001', message = 'INVALID_INPUT', detail = 'Unknown age group; choose one of the club age groups.';
  end if;
  return new;
end;
$$;
create trigger competitions_age_group_valid before insert or update of age_group on public.competitions
  for each row execute function private.competitions_age_group_valid();

-- ══ Safeguarding register ══════════════════════════════════════════════════════════════════════════
create table public.safeguarding_checks (
  id uuid primary key default gen_random_uuid(),
  subject_user_id uuid references auth.users(id) on delete cascade,
  volunteer_name text check (volunteer_name is null or (btrim(volunteer_name) <> '' and length(volunteer_name) <= 120)),
  check_type text not null check (check_type = any (private.safeguarding_types())),
  reference text check (reference is null or length(reference) <= 120),
  issued_on date not null,
  expires_on date,
  verified_by uuid references auth.users(id) on delete set null,
  verified_on date not null default current_date,
  notes text check (notes is null or length(notes) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- exactly one subject: an account, or a volunteer without one
  check ((subject_user_id is null) <> (volunteer_name is null)),
  check (expires_on is null or expires_on >= issued_on)
);
create index safeguarding_checks_subject_idx on public.safeguarding_checks (subject_user_id, check_type);
create index safeguarding_checks_verified_by_idx on public.safeguarding_checks (verified_by);
create index safeguarding_checks_expiry_idx on public.safeguarding_checks (expires_on);
create trigger safeguarding_checks_set_updated_at before update on public.safeguarding_checks
  for each row execute function private.set_updated_at();
alter table public.safeguarding_checks enable row level security;
-- Select only: writes go through the admin RPCs below.
grant select on public.safeguarding_checks to authenticated;
create policy safeguarding_checks_select on public.safeguarding_checks for select to authenticated
  using (subject_user_id = (select auth.uid()) or (select private.has_capability('admin')));

create function private.safeguarding_status(expires_on date, today date)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when expires_on is null then 'valid'
              when expires_on < today then 'expired'
              when expires_on <= today + 30 then 'expiring'
              else 'valid' end;
$$;

create function private.safeguarding_type_label(check_type text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case check_type
    when 'police_clearance' then 'Police clearance certificate'
    when 'nrso' then 'National Register for Sex Offenders check'
    when 'child_protection_register' then 'Child Protection Register check'
    when 'first_aid' then 'First aid certificate'
    when 'coaching_accreditation' then 'Coaching accreditation'
    else check_type end;
$$;

create function private.safeguarding_person_name(uid uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select p.first_name || ' ' || p.last_name from public.players p where p.user_id = uid),
                  (select u.email::text from auth.users u where u.id = uid));
$$;

-- The register as jsonb: one entry per subject with the LATEST check of each type. only_user = one account's entry only
-- (present even with no checks); null = every coach plus everyone with a check, and the volunteers.
-- status: expired > missing (a required type never recorded) > expiring > valid.
create function private.safeguarding_build(only_user uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  req text[];
  today date;
begin
  select s.safeguarding_required_types, (now() at time zone s.timezone)::date into req, today
    from public.club_settings s limit 1;
  return coalesce((
    with subj as (
      select u.id as user_id, null::text as vname, u.id::text as skey, u.email::text as email
        from auth.users u
       where case when only_user is null
                  then u.id in (select r.user_id from public.user_roles r where r.role = 'coach')
                       or u.id in (select c.subject_user_id from public.safeguarding_checks c where c.subject_user_id is not null)
                  else u.id = only_user end
      union all
      select null::uuid, min(c.volunteer_name), 'v:' || lower(c.volunteer_name), null::text
        from public.safeguarding_checks c
       where only_user is null and c.volunteer_name is not null
       group by lower(c.volunteer_name)
    ),
    latest as (
      select distinct on (c.skey, c.check_type) c.*
        from (select x.*, coalesce(x.subject_user_id::text, 'v:' || lower(x.volunteer_name)) as skey
                from public.safeguarding_checks x) c
       order by c.skey, c.check_type, c.issued_on desc, c.created_at desc
    ),
    built as (
      select s.user_id, s.vname, s.skey, s.email,
             coalesce((select jsonb_agg(jsonb_build_object(
                         'id', l.id, 'check_type', l.check_type, 'reference', l.reference,
                         'issued_on', l.issued_on, 'expires_on', l.expires_on,
                         'status', private.safeguarding_status(l.expires_on, today),
                         'verified_on', l.verified_on,
                         'verified_by_name', private.safeguarding_person_name(l.verified_by),
                         'notes', l.notes) order by l.check_type)
                         from latest l where l.skey = s.skey), '[]'::jsonb) as checks,
             coalesce((select jsonb_agg(t order by t) from unnest(req) t
                        where not exists (select 1 from latest l where l.skey = s.skey and l.check_type = t)), '[]'::jsonb) as missing
        from subj s
    )
    select jsonb_agg(jsonb_build_object(
             'subject_user_id', b.user_id,
             'volunteer_name', b.vname,
             'display_name', coalesce(case when b.user_id is not null then private.safeguarding_person_name(b.user_id) end, b.vname),
             'email', b.email,
             'is_coach', b.user_id is not null and exists (select 1 from public.user_roles r where r.user_id = b.user_id and r.role = 'coach'),
             'status', case
               when exists (select 1 from jsonb_array_elements(b.checks) k where k ->> 'status' = 'expired') then 'expired'
               when jsonb_array_length(b.missing) > 0 then 'missing'
               when exists (select 1 from jsonb_array_elements(b.checks) k where k ->> 'status' = 'expiring') then 'expiring'
               else 'valid' end,
             'checks', b.checks,
             'missing', b.missing)
           order by case
               when exists (select 1 from jsonb_array_elements(b.checks) k where k ->> 'status' = 'expired') then 0
               when jsonb_array_length(b.missing) > 0 then 1
               when exists (select 1 from jsonb_array_elements(b.checks) k where k ->> 'status' = 'expiring') then 2
               else 3 end,
             lower(coalesce(case when b.user_id is not null then private.safeguarding_person_name(b.user_id) end, b.vname)))
      from built b), '[]'::jsonb);
end;
$$;

-- Admin: the whole register.
create function private.list_safeguarding_overview_impl()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.begin_rpc('list_safeguarding_overview');
  if (select auth.uid()) is null then
    perform private.raise_error('NOT_AUTHENTICATED', 'Sign in required.');
  end if;
  if not private.has_capability('admin') then
    perform private.raise_error('FORBIDDEN', 'Only an admin can see the safeguarding register.');
  end if;
  return private.safeguarding_build(null);
end;
$$;

-- Anyone signed in: their own standing (and the club rules the warning banners need).
create function private.my_safeguarding_status_impl()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  s public.club_settings;
begin
  perform private.begin_rpc('my_safeguarding_status');
  if uid is null then
    perform private.raise_error('NOT_AUTHENTICATED', 'Sign in required.');
  end if;
  select * into s from public.club_settings limit 1;
  return (private.safeguarding_build(uid) -> 0)
    || jsonb_build_object('require_for_junior_coaching', s.require_safeguarding_for_junior_coaching,
                          'required_types', to_jsonb(s.safeguarding_required_types));
end;
$$;

-- Admin: record or amend a check. A new check (check_id null) names its subject: an account OR a volunteer; amending
-- cannot move a check to another person. verified_by / verified_on are the admin and today.
create function private.save_safeguarding_check_impl(check_id uuid, subject_user_id uuid, volunteer_name text,
                                                     check_type text, reference text, issued_on date,
                                                     expires_on date, notes text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  cid uuid := save_safeguarding_check_impl.check_id;
  vname text := nullif(regexp_replace(btrim(coalesce(save_safeguarding_check_impl.volunteer_name, '')), '\s+', ' ', 'g'), '');
  today date := (now() at time zone (select s.timezone from public.club_settings s limit 1))::date;
begin
  perform private.begin_rpc('save_safeguarding_check');
  if uid is null then
    perform private.raise_error('NOT_AUTHENTICATED', 'Sign in required.');
  end if;
  perform private.assert_writable();
  if not private.has_capability('admin') then
    perform private.raise_error('FORBIDDEN', 'Only an admin can record safeguarding checks.');
  end if;
  if check_type is null or check_type <> all (private.safeguarding_types()) then
    perform private.raise_error('INVALID_INPUT', 'Choose a check type.');
  end if;
  if issued_on is null or issued_on > today + 1 then
    perform private.raise_error('INVALID_INPUT', 'Give the date the check was issued (not in the future).');
  end if;
  if expires_on is not null and expires_on < issued_on then
    perform private.raise_error('INVALID_INPUT', 'The expiry date is before the issue date.');
  end if;
  if length(coalesce(reference, '')) > 120 or length(coalesce(notes, '')) > 500 or length(coalesce(vname, '')) > 120 then
    perform private.raise_error('INVALID_INPUT', 'A reference is up to 120 characters and notes up to 500.');
  end if;
  if cid is null then
    if (subject_user_id is null) = (vname is null) then
      perform private.raise_error('INVALID_INPUT', 'Choose an account or enter a volunteer name (not both).');
    end if;
    if subject_user_id is not null and not exists (select 1 from auth.users u where u.id = subject_user_id) then
      perform private.raise_error('NOT_FOUND', 'That account does not exist.');
    end if;
    insert into public.safeguarding_checks (subject_user_id, volunteer_name, check_type, reference, issued_on,
                                            expires_on, verified_by, verified_on, notes)
    values (subject_user_id, vname, check_type, nullif(btrim(coalesce(reference, '')), ''), issued_on, expires_on,
            uid, today, nullif(btrim(coalesce(notes, '')), ''))
    returning safeguarding_checks.id into cid;
  else
    update public.safeguarding_checks c
       set check_type = save_safeguarding_check_impl.check_type,
           reference = nullif(btrim(coalesce(save_safeguarding_check_impl.reference, '')), ''),
           issued_on = save_safeguarding_check_impl.issued_on,
           expires_on = save_safeguarding_check_impl.expires_on,
           verified_by = uid, verified_on = today,
           notes = nullif(btrim(coalesce(save_safeguarding_check_impl.notes, '')), '')
     where c.id = cid;
    if not found then
      perform private.raise_error('NOT_FOUND', 'Check not found.');
    end if;
  end if;
  return cid;
end;
$$;

create function private.delete_safeguarding_check_impl(check_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.begin_rpc('delete_safeguarding_check');
  if (select auth.uid()) is null then
    perform private.raise_error('NOT_AUTHENTICATED', 'Sign in required.');
  end if;
  perform private.assert_writable();
  if not private.has_capability('admin') then
    perform private.raise_error('FORBIDDEN', 'Only an admin can remove safeguarding checks.');
  end if;
  delete from public.safeguarding_checks c where c.id = delete_safeguarding_check_impl.check_id;
  if not found then
    perform private.raise_error('NOT_FOUND', 'Check not found.');
  end if;
end;
$$;

create function public.list_safeguarding_overview()
returns jsonb language sql security invoker set search_path = ''
as $$ select private.list_safeguarding_overview_impl(); $$;
create function public.my_safeguarding_status()
returns jsonb language sql security invoker set search_path = ''
as $$ select private.my_safeguarding_status_impl(); $$;
create function public.save_safeguarding_check(check_id uuid, subject_user_id uuid, volunteer_name text, check_type text,
                                               reference text, issued_on date, expires_on date, notes text)
returns uuid language sql security invoker set search_path = ''
as $$ select private.save_safeguarding_check_impl(check_id, subject_user_id, volunteer_name, check_type, reference, issued_on, expires_on, notes); $$;
create function public.delete_safeguarding_check(check_id uuid)
returns void language sql security invoker set search_path = ''
as $$ select private.delete_safeguarding_check_impl(check_id); $$;

grant execute on function private.list_safeguarding_overview_impl(), private.my_safeguarding_status_impl(),
  private.save_safeguarding_check_impl(uuid, uuid, text, text, text, date, date, text),
  private.delete_safeguarding_check_impl(uuid),
  public.list_safeguarding_overview(), public.my_safeguarding_status(),
  public.save_safeguarding_check(uuid, uuid, text, text, text, date, date, text),
  public.delete_safeguarding_check(uuid) to authenticated;

-- ══ Reminders ══════════════════════════════════════════════════════════════════════════════════════
-- Daily. For the LATEST check of each type per person: stage '30' while 8-30 days remain, '7' in the last 7 days, '0'
-- for one that lapsed in the last 14 days. One notification per check, stage and recipient (idempotency key): the person
-- (when they have an account) and every admin (an admin is not told twice about their own check).
create function private.send_safeguarding_reminders()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  a record;
  n int := 0;
  today date := (now() at time zone (select s.timezone from public.club_settings s limit 1))::date;
  days int;
  who text;
  what text;
  body text;
begin
  for r in
    with latest as (
      select distinct on (c.skey, c.check_type) c.*
        from (select x.*, coalesce(x.subject_user_id::text, 'v:' || lower(x.volunteer_name)) as skey
                from public.safeguarding_checks x) c
       order by c.skey, c.check_type, c.issued_on desc, c.created_at desc)
    select l.id, l.subject_user_id, l.volunteer_name, l.check_type, l.expires_on,
           case when l.expires_on < today then '0' when l.expires_on <= today + 7 then '7' else '30' end as stage
      from latest l
     where l.expires_on is not null and l.expires_on <= today + 30 and l.expires_on >= today - 14
  loop
    days := r.expires_on - today;
    who := coalesce(case when r.subject_user_id is not null then private.safeguarding_person_name(r.subject_user_id) end,
                    r.volunteer_name);
    what := private.safeguarding_type_label(r.check_type);
    body := case when days < 0 then 'expired on ' else 'expires on ' end
            || to_char(r.expires_on, 'FMDD Mon YYYY')
            || case when days >= 0 then ' (in ' || days || case when days = 1 then ' day)' else ' days)' end else '' end;
    if r.subject_user_id is not null then
      perform private.notify(r.subject_user_id, 'safeguarding_expiring',
        case when days < 0 then 'A safeguarding check has expired' else 'A safeguarding check is due for renewal' end,
        'Your ' || what || ' ' || body || '. Renew it and give the new certificate to a club admin so it can be recorded.',
        jsonb_build_object('check_id', r.id, 'check_type', r.check_type, 'expires_on', r.expires_on, 'stage', r.stage),
        'safeguarding_expiring:' || r.id || ':' || r.stage || ':' || r.subject_user_id);
    end if;
    for a in select distinct ur.user_id from public.user_roles ur where ur.role = 'admin' loop
      continue when a.user_id is not distinct from r.subject_user_id;
      perform private.notify(a.user_id, 'safeguarding_admin',
        case when days < 0 then 'A safeguarding check has expired' else 'A safeguarding check is due for renewal' end,
        who || '''s ' || what || ' ' || body || '.',
        jsonb_build_object('check_id', r.id, 'check_type', r.check_type, 'expires_on', r.expires_on, 'stage', r.stage),
        'safeguarding_admin:' || r.id || ':' || r.stage || ':' || a.user_id);
    end loop;
    n := n + 1;
  end loop;
  return n;
end;
$$;
select cron.schedule('safeguarding-reminders', '30 6 * * *',
  $$select set_config('app.source', 'cron:safeguarding_reminders', true); select private.send_safeguarding_reminders();$$);

-- Notification links (mirrors lib/notifications.ts): a person goes to their own standing, an admin to the register.
create or replace function private.notification_path(type text, data jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select coalesce(case
    when type like 'availability%' then '/availability/' || nullif(data ->> 'window_id', '')
    when type like 'selection%' then '/selection/' || nullif(data ->> 'match_id', '')
    when type = 'match_completed' then '/matches/' || nullif(data ->> 'match_id', '')
    when type = 'order_proof' then '/admin/orders'
    when type like 'order\_%' then '/shop/order/' || nullif(data ->> 'order_id', '')
    when type like 'membership%' then '/shop' || coalesce('?for=' || nullif(data ->> 'player_id', ''), '')
    when type = 'claim_reviewed' then '/dashboard'
    when type = 'safeguarding_admin' then '/admin/safeguarding'
    when type = 'safeguarding_expiring' then '/dashboard/safeguarding'
  end, '/notifications');
$$;

-- ══ bootstrap_apply carries the new settings (same body as 20261202000300 plus the new columns) ════
create or replace function private.bootstrap_apply(settings jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  patch jsonb := coalesce(settings, '{}'::jsonb);
  ent jsonb;
  merged public.club_settings;
  merged_ent public.club_entitlements;
begin
  if jsonb_typeof(patch) <> 'object' then
    perform private.raise_error('INVALID_INPUT', 'settings must be a JSON object.');
  end if;
  -- Optional "entitlements": {plan, features, billing_status, trial_ends_at, grace_ends_at} for the operator row.
  ent := patch -> 'entitlements';
  patch := patch - 'entitlements';
  perform private.bootstrap_validate('public.club_settings'::regclass, patch, 'settings');
  if ent is not null then
    perform private.bootstrap_validate('public.club_entitlements'::regclass, ent, 'entitlements');
    if ent ? 'features' and exists (select 1 from jsonb_each(ent -> 'features') f where jsonb_typeof(f.value) <> 'boolean') then
      perform private.raise_error('INVALID_INPUT', 'entitlements.features values must be JSON booleans.');
    end if;
  end if;
  begin
    merged := jsonb_populate_record(null::public.club_settings,
      (select to_jsonb(s) from public.club_settings s) || patch);
    update public.club_settings set
      name = merged.name, short_name = merged.short_name,
      primary_colour = merged.primary_colour, secondary_colour = merged.secondary_colour,
      logo_url = merged.logo_url, favicon_url = merged.favicon_url,
      contact_email = merged.contact_email, timezone = merged.timezone, currency = merged.currency,
      bank_name = merged.bank_name, bank_account_name = merged.bank_account_name,
      bank_account_number = merged.bank_account_number, bank_branch_code = merged.bank_branch_code,
      order_ref_prefix = merged.order_ref_prefix, default_scoring_mode = merged.default_scoring_mode,
      junior_display = merged.junior_display, default_xi_size = merged.default_xi_size,
      require_admin_mfa = merged.require_admin_mfa,
      require_membership_for_selection = merged.require_membership_for_selection,
      audit_retention_years = merged.audit_retention_years,
      address = merged.address, social_links = merged.social_links,
      age_bands = merged.age_bands, age_cutoff_month = merged.age_cutoff_month, age_cutoff_day = merged.age_cutoff_day,
      require_safeguarding_for_junior_coaching = merged.require_safeguarding_for_junior_coaching,
      safeguarding_required_types = merged.safeguarding_required_types;
    if ent is not null then
      merged_ent := jsonb_populate_record(null::public.club_entitlements,
        (select to_jsonb(e) from public.club_entitlements e) || ent);
      update public.club_entitlements set
        plan = merged_ent.plan, features = merged_ent.features, billing_status = merged_ent.billing_status,
        trial_ends_at = merged_ent.trial_ends_at, grace_ends_at = merged_ent.grace_ends_at;
    end if;
  exception when data_exception or integrity_constraint_violation then
    perform private.raise_error('INVALID_INPUT', 'Invalid bootstrap settings: ' || sqlerrm);
  end;
end;
$$;

-- ══ POPIA: export includes your safeguarding checks; erasure removes them ═════════════════════════
create or replace function private.export_my_data_impl()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  em text;
  pids uuid[];
begin
  perform private.begin_rpc('export_my_data');
  if uid is null then
    perform private.raise_error('NOT_AUTHENTICATED', 'Sign in required.');
  end if;
  perform private.check_rate_limit('export_my_data', 10, interval '1 hour');
  select u.email into em from auth.users u where u.id = uid;
  -- Your own profile (linked or archived) plus the dependants you are a guardian of.
  select array_agg(distinct x.id) into pids from (
    select p.id from public.players p where p.user_id = uid
    union
    select g.player_id from public.player_guardians g where g.guardian_user_id = uid
  ) x(id);
  pids := coalesce(pids, '{}');

  return jsonb_build_object(
    'exported_at', now(),
    'club', (select s.name from public.club_settings s limit 1),
    'account', (select jsonb_build_object('id', u.id, 'email', u.email, 'created_at', u.created_at,
                                          'last_sign_in_at', u.last_sign_in_at,
                                          'privacy_notice_version', u.raw_user_meta_data ->> 'privacy_notice_version')
                  from auth.users u where u.id = uid),
    'capabilities', coalesce((select jsonb_agg(r.role order by r.role) from public.user_roles r where r.user_id = uid), '[]'),
    'notification_settings', (select to_jsonb(n) - 'user_id' from public.notification_settings n where n.user_id = uid),
    'players', coalesce((select jsonb_agg(to_jsonb(p) order by p.created_at) from public.players p where p.id = any (pids)), '[]'),
    'player_private', coalesce((select jsonb_agg(to_jsonb(pp)) from public.player_private pp where pp.player_id = any (pids)), '[]'),
    'guardians', coalesce((select jsonb_agg(jsonb_build_object('player_id', g.player_id, 'relationship', g.relationship,
                                                               'is_you', g.guardian_user_id = uid, 'created_at', g.created_at))
                             from public.player_guardians g where g.player_id = any (pids)), '[]'),
    'consents', coalesce((select jsonb_agg(to_jsonb(c) order by c.given_at) from public.consents c
                           where c.subject_player_id = any (pids) or c.given_by_user_id = uid), '[]'),
    'availability', coalesce((select jsonb_agg(to_jsonb(a) order by a.submitted_at) from public.player_availability a
                               where a.player_id = any (pids)), '[]'),
    'selections', coalesce((select jsonb_agg(to_jsonb(s) order by s.match_id) from public.selections s
                             where s.player_id = any (pids)), '[]'),
    'memberships', coalesce((select jsonb_agg(to_jsonb(m) order by m.created_at) from public.memberships m
                              where m.user_id = uid or m.player_id = any (pids)), '[]'),
    'orders', coalesce((select jsonb_agg((to_jsonb(o) - 'guest_token_hash')
                                         || jsonb_build_object('items', (select coalesce(jsonb_agg(to_jsonb(i)), '[]')
                                                                           from public.order_items i where i.order_id = o.id))
                                         order by o.created_at)
                          from public.orders o
                         where o.user_id = uid or o.player_id = any (pids)
                            or (em is not null and lower(o.customer_email) = lower(em))), '[]'),
    'claims', coalesce((select jsonb_agg(to_jsonb(c) order by c.created_at) from public.player_claims c where c.user_id = uid), '[]'),
    'enquiries', coalesce((select jsonb_agg(to_jsonb(e) - 'handled_by' order by e.created_at) from public.enquiries e
                            where em is not null and lower(e.email) = lower(em)), '[]'),
    'notifications', coalesce((select jsonb_agg(to_jsonb(n) - 'user_id' order by n.created_at) from public.notifications n
                                where n.user_id = uid), '[]'),
    'photo_tags', coalesce((select jsonb_agg(jsonb_build_object('player_id', t.player_id, 'photo_id', t.photo_id,
                                                                 'album', a.title, 'album_date', a.event_date,
                                                                 'caption', ph.caption, 'published', ph.is_published and a.is_published)
                                             order by a.event_date, ph.sort_order)
                              from public.gallery_photo_players t
                              join public.gallery_photos ph on ph.id = t.photo_id
                              join public.gallery_albums a on a.id = ph.album_id
                             where t.player_id = any (pids)), '[]'),
    'safeguarding_checks', coalesce((select jsonb_agg((to_jsonb(c) - 'subject_user_id' - 'verified_by') order by c.issued_on, c.check_type)
                                      from public.safeguarding_checks c where c.subject_user_id = uid), '[]')
  );
end;
$$;

create or replace function private.prepare_my_erasure_impl()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  pid uuid;
  em text;
begin
  perform private.begin_rpc('prepare_my_erasure');
  if uid is null then
    perform private.raise_error('NOT_AUTHENTICATED', 'Sign in required.');
  end if;
  if exists (select 1 from public.user_roles r where r.user_id = uid and r.role = 'admin')
     and (select count(*) from public.user_roles r where r.role = 'admin') = 1 then
    perform private.raise_error('LAST_ADMIN', 'You are the only admin: make someone else an admin first.');
  end if;
  select u.email into em from auth.users u where u.id = uid;
  select p.id into pid from public.players p where p.user_id = uid;
  if pid is not null then
    update public.player_private pp
       set email = null, phone = null, date_of_birth = null, emergency_contact_name = null,
           emergency_contact_phone = null, medical_notes = null
     where pp.player_id = pid;
    update public.players p set is_active = false, archived_at = coalesce(p.archived_at, now()) where p.id = pid;
    -- Gallery: photos of this person come down (staff re-review them) and the tags are removed.
    update public.gallery_photos g set is_published = false
     where g.is_published and g.id in (select t.photo_id from public.gallery_photo_players t where t.player_id = pid);
    delete from public.gallery_photo_players t where t.player_id = pid;
  end if;
  -- Safeguarding checks recorded about this account are personal data: removed with it.
  delete from public.safeguarding_checks c where c.subject_user_id = uid;
  update public.consents c set withdrawn_at = now() where c.given_by_user_id = uid and c.withdrawn_at is null;
  return jsonb_build_object('user_id', uid, 'player_id', pid, 'email', em);
end;
$$;

-- Audit erasure: rows about a person's safeguarding checks are pseudonymised and lose the reference and notes.
create or replace function audit.redact_pii(v jsonb, table_name text)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case when v is null then null else coalesce(
    (select jsonb_object_agg(e.key, case
              when e.key ~ '((^|_)email$|(^|_)phone$|^emergency_contact_|^customer_)'
                or e.key in ('first_name', 'last_name', 'display_name', 'date_of_birth', 'medical_notes', 'shipping_address')
                or (redact_pii.table_name = 'enquiries' and e.key in ('name', 'message'))
                or (redact_pii.table_name = 'safeguarding_checks' and e.key in ('reference', 'notes', 'volunteer_name'))
                then 'null'::jsonb
              else e.value end)
       from jsonb_each(v) e),
    '{}'::jsonb) end;
$$;

create or replace function audit.pseudonymise_subject(user_id uuid, player_id uuid, subject_email text default null)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  subject_keys constant jsonb := '{
    "players": ["id", "user_id"],
    "player_private": ["player_id"],
    "player_guardians": ["guardian_user_id", "player_id"],
    "player_claims": ["user_id", "player_id"],
    "player_claim_invites": ["player_id"],
    "orders": ["user_id", "player_id"],
    "memberships": ["user_id", "player_id"],
    "consents": ["subject_player_id", "given_by_user_id"],
    "notifications": ["user_id"],
    "notification_settings": ["user_id"],
    "user_roles": ["user_id"],
    "match_players": ["player_id"],
    "safeguarding_checks": ["subject_user_id"]
  }'::jsonb;
  uid_t text := coalesce(pseudonymise_subject.user_id::text, '');
  pid_t text := coalesce(pseudonymise_subject.player_id::text, '');
  subject text[] := array_remove(array[pseudonymise_subject.user_id::text, pseudonymise_subject.player_id::text], null);
  email_l text := nullif(lower(btrim(coalesce(subject_email, ''))), '');
  pseudonym text := gen_random_uuid()::text;
  n int;
begin
  -- Operator only: service_role (or a direct owner connection); EXECUTE is granted to service_role alone.
  if coalesce((select auth.jwt()) ->> 'role', 'service_role') <> 'service_role' then
    perform private.raise_error('FORBIDDEN', 'Operator only.');
  end if;
  if cardinality(subject) = 0 and email_l is null then
    perform private.raise_error('INVALID_INPUT', 'A user_id, player_id or subject_email is required.');
  end if;

  perform set_config('app.audit_maintenance', 'on', true);
  with about as (
    -- Records (table, record_id) whose data subject is this person, judged on the original ids.
    select distinct a.table_name, a.record_id
      from audit.log a
     where (subject_keys ? a.table_name
            and (exists (select 1 from unnest(string_to_array(a.record_id, ':')) c where c = any (subject))
                 or exists (select 1 from jsonb_array_elements_text(subject_keys -> a.table_name) k
                             where a.old_values ->> k = any (subject) or a.new_values ->> k = any (subject))))
        or (a.table_name = 'enquiries' and email_l is not null
            and (lower(a.old_values ->> 'email') = email_l or lower(a.new_values ->> 'email') = email_l))
  ),
  target as (
    select l.id, (l.table_name, l.record_id) in (select * from about) as is_about
      from audit.log l
     where (l.table_name, l.record_id) in (select * from about)
        or exists (select 1 from unnest(subject) s
                    where l.actor_user_id::text = s
                       or strpos(l.record_id, s) > 0
                       or strpos(coalesce(l.old_values::text, ''), s) > 0
                       or strpos(coalesce(l.new_values::text, ''), s) > 0)
  )
  update audit.log l
     set actor_user_id = case when l.actor_user_id::text = any (subject) then pseudonym::uuid else l.actor_user_id end,
         record_id = replace(replace(l.record_id, uid_t, pseudonym), pid_t, pseudonym),
         old_values = replace(replace((case when t.is_about then audit.redact_pii(l.old_values, l.table_name)
                                            else l.old_values end)::text, uid_t, pseudonym), pid_t, pseudonym)::jsonb,
         new_values = replace(replace((case when t.is_about then audit.redact_pii(l.new_values, l.table_name)
                                            else l.new_values end)::text, uid_t, pseudonym), pid_t, pseudonym)::jsonb
    from target t
   where t.id = l.id;
  get diagnostics n = row_count;
  perform set_config('app.audit_maintenance', 'off', true);
  return n;
end;
$$;
