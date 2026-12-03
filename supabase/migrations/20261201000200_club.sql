-- Club configuration, operator entitlements, billing enforcement, reference data.

-- ── club_settings (singleton) ───────────────────────────────────────────────
create table public.club_settings (
  id boolean primary key default true check (id),
  name text not null default 'My Cricket Club',
  short_name text not null default 'CLUB',
  primary_colour text not null default '#0b5d3b' check (primary_colour ~ '^#[0-9a-fA-F]{6}$'),
  secondary_colour text not null default '#f5c518' check (secondary_colour ~ '^#[0-9a-fA-F]{6}$'),
  logo_url text check (logo_url is null or logo_url ~* '^https://'),
  favicon_url text check (favicon_url is null or favicon_url ~* '^https://'),
  contact_email text,
  timezone text not null default 'Africa/Johannesburg',
  currency text not null default 'ZAR',
  bank_name text,
  bank_account_name text,
  bank_account_number text,
  bank_branch_code text,
  order_ref_prefix text not null default 'CLUB' check (order_ref_prefix ~ '^[A-Z0-9]{2,10}$'),
  default_scoring_mode text not null default 'club' check (default_scoring_mode in ('club','professional')),
  junior_display text not null default 'first_name_initial'
    check (junior_display in ('full','first_name_initial','hidden')),
  default_xi_size int not null default 11 check (default_xi_size between 2 and 15),
  require_admin_mfa boolean not null default false,
  require_membership_for_selection boolean not null default false,
  -- Retention floor (POPIA / financial records): commerce >= 7 years, everything else >= 1 year; whole years only.
  audit_retention_years jsonb not null default '{"commerce":7,"default":2}'
    constraint club_settings_audit_retention_years_valid check (
      case when jsonb_typeof(audit_retention_years) = 'object'
             and jsonb_typeof(audit_retention_years -> 'commerce') = 'number'
             and jsonb_typeof(audit_retention_years -> 'default') = 'number'
           then (audit_retention_years ->> 'commerce')::numeric between 7 and 100
            and (audit_retention_years ->> 'default')::numeric between 1 and 100
            and (audit_retention_years ->> 'commerce')::numeric % 1 = 0
            and (audit_retention_years ->> 'default')::numeric % 1 = 0
           else false end),
  updated_at timestamptz not null default now()
);
create trigger club_settings_updated_at before update on public.club_settings
  for each row execute function private.set_updated_at();
alter table public.club_settings enable row level security;
create policy club_settings_select on public.club_settings
  for select to anon, authenticated using (true);
-- Bank details are not for anonymous visitors (column-level grant).
grant select (id, name, short_name, primary_colour, secondary_colour, logo_url, favicon_url,
  contact_email, timezone, currency, order_ref_prefix, default_scoring_mode, junior_display,
  default_xi_size, require_admin_mfa, require_membership_for_selection, updated_at)
  on public.club_settings to anon;
grant select on public.club_settings to authenticated;
grant select, update on public.club_settings to service_role;
insert into public.club_settings default values;

-- ── club_entitlements (singleton, operator-written via service_role only) ───
create table public.club_entitlements (
  id boolean primary key default true check (id),
  plan text not null default 'standard',
  features jsonb not null default '{}',
  billing_status text not null default 'trial'
    check (billing_status in ('trial','active','past_due','suspended')),
  trial_ends_at timestamptz,
  grace_ends_at timestamptz,
  updated_at timestamptz not null default now(),
  -- past_due without a grace end would never be suspended by the billing cron.
  constraint club_entitlements_past_due_needs_grace check (billing_status <> 'past_due' or grace_ends_at is not null)
);
create trigger club_entitlements_updated_at before update on public.club_entitlements
  for each row execute function private.set_updated_at();
alter table public.club_entitlements enable row level security;
create policy club_entitlements_select on public.club_entitlements
  for select to authenticated using (true);
-- No write policies; service_role bypasses RLS and holds the only write grant.
grant select on public.club_entitlements to authenticated;
grant select, update on public.club_entitlements to service_role;
insert into public.club_entitlements (features)
  values ('{"professional_scoring":true,"analytics":true,"shop":true,"juniors":true}');

-- ── Enforcement helpers ─────────────────────────────────────────────────────
create function private.club_writable()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select e.billing_status <> 'suspended' from public.club_entitlements e), false);
$$;

-- Fail closed: a feature is enabled only when its key is explicitly true.
create function private.feature_enabled(name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select (e.features ->> name)::boolean from public.club_entitlements e), false);
$$;

create function private.assert_writable(feature text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.club_writable() then
    perform private.raise_error('CLUB_SUSPENDED', 'This club is read-only while its subscription is suspended.');
  end if;
  if feature is not null and not private.feature_enabled(feature) then
    perform private.raise_error('FEATURE_DISABLED', 'This feature is not included in the club''s plan.');
  end if;
end;
$$;

grant execute on function private.club_writable() to anon, authenticated, service_role;
grant execute on function private.feature_enabled(text) to anon, authenticated, service_role;
grant execute on function private.assert_writable(text) to anon, authenticated, service_role;

-- ── Bootstrap (operator / provisioning only) ────────────────────────────────
-- Strict JSON → singleton row merge used by bootstrap_club. Every key must be a writable column of tbl (else
-- INVALID_INPUT: a typo such as "require_admin_mfa_" must not silently leave MFA off), each value must have the
-- column's JSON type (boolean / number / object / string; null only for nullable columns), and any cast, CHECK
-- or NOT NULL failure is reported as INVALID_INPUT instead of a raw SQL error.
create function private.bootstrap_validate(tbl regclass, patch jsonb, what text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  k text;
  v jsonb;
  typ text;
  required boolean;
  want text;
begin
  if jsonb_typeof(patch) is distinct from 'object' then
    perform private.raise_error('INVALID_INPUT', what || ' must be a JSON object.');
  end if;
  for k, v in select e.key, e.value from jsonb_each(patch) e loop
    select pg_catalog.format_type(a.atttypid, a.atttypmod), a.attnotnull into typ, required
      from pg_catalog.pg_attribute a
     where a.attrelid = tbl and a.attname = k and a.attnum > 0 and not a.attisdropped
       and a.attname not in ('id', 'updated_at');
    if not found then
      perform private.raise_error('INVALID_INPUT', 'Unknown ' || what || ' key: ' || k || '.');
    end if;
    want := case when typ = 'boolean' then 'boolean'
                 when typ in ('integer', 'smallint', 'bigint', 'numeric') then 'number'
                 when typ = 'jsonb' then 'object'
                 else 'string' end;
    if jsonb_typeof(v) = 'null' then
      if required then
        perform private.raise_error('INVALID_INPUT', what || ' key ' || k || ' cannot be null.');
      end if;
    elsif jsonb_typeof(v) <> want then
      perform private.raise_error('INVALID_INPUT', what || ' key ' || k || ' must be a JSON ' || want || '.');
    end if;
  end loop;
end;
$$;
revoke execute on function private.bootstrap_validate(regclass, jsonb, text) from public, anon, authenticated;

create function private.bootstrap_apply(settings jsonb)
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
      audit_retention_years = merged.audit_retention_years;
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
revoke execute on function private.bootstrap_apply(jsonb) from public, anon, authenticated;

create function private.bootstrap_club(settings jsonb, admin_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.begin_rpc('bootstrap_club');
  if not exists (select 1 from auth.users u where u.id = admin_user_id) then
    perform private.raise_error('NOT_FOUND', 'Admin user does not exist in auth.users.');
  end if;
  perform private.bootstrap_apply(settings);
  -- Task 4 extends this function to grant the admin role to admin_user_id.
end;
$$;
revoke execute on function private.bootstrap_club(jsonb, uuid) from public, anon, authenticated;
grant execute on function private.bootstrap_club(jsonb, uuid) to service_role;
grant usage on schema private to service_role;

-- ── Billing cron ────────────────────────────────────────────────────────────
create function private.billing_suspend_after_grace()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.club_entitlements
     set billing_status = 'suspended'
   where billing_status = 'past_due' and grace_ends_at < now();
$$;

select cron.schedule('billing-suspend-after-grace', '15 0 * * *',
  $$select set_config('app.source', 'cron:billing_suspend', true); select private.billing_suspend_after_grace();$$);

-- ── Reference data (public read; write policies arrive with has_capability) ─
create table public.seasons (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  start_date date not null,
  end_date date not null,
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date >= start_date)
);
create unique index seasons_one_active on public.seasons (is_active) where is_active;
create trigger seasons_updated_at before update on public.seasons
  for each row execute function private.set_updated_at();

create table public.competitions (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  season_id uuid not null references public.seasons(id) on delete restrict,
  type public.competition_type not null default 'league',
  category text not null default 'senior' check (category in ('senior','junior')),
  match_format public.match_format not null default 't20',
  overs_per_innings int not null default 20 check (overs_per_innings between 1 and 100),
  max_overs_per_bowler int check (max_overs_per_bowler is null or max_overs_per_bowler > 0),
  xi_size int not null default 11 check (xi_size between 2 and 15),
  last_man_stands boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index competitions_season_id_idx on public.competitions (season_id);
create trigger competitions_updated_at before update on public.competitions
  for each row execute function private.set_updated_at();

create table public.grounds (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  location text,
  capacity int check (capacity is null or capacity >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger grounds_updated_at before update on public.grounds
  for each row execute function private.set_updated_at();

create table public.opponents (
  id uuid primary key default gen_random_uuid(),
  canonical_name text not null unique,
  short_name text,
  aliases text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger opponents_updated_at before update on public.opponents
  for each row execute function private.set_updated_at();

alter table public.seasons enable row level security;
alter table public.competitions enable row level security;
alter table public.grounds enable row level security;
alter table public.opponents enable row level security;
create policy seasons_select on public.seasons for select to anon, authenticated using (true);
create policy competitions_select on public.competitions for select to anon, authenticated using (true);
create policy grounds_select on public.grounds for select to anon, authenticated using (true);
create policy opponents_select on public.opponents for select to anon, authenticated using (true);
grant select on public.seasons, public.competitions, public.grounds, public.opponents to anon, authenticated;
grant select, insert, update, delete on public.seasons, public.competitions, public.grounds, public.opponents to service_role;
