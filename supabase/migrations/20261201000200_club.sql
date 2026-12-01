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
  default_scoring_mode text not null default 'basic' check (default_scoring_mode in ('basic','professional')),
  junior_display text not null default 'first_name_initial'
    check (junior_display in ('full','first_name_initial','hidden')),
  default_xi_size int not null default 11 check (default_xi_size between 2 and 15),
  require_admin_mfa boolean not null default false,
  require_membership_for_selection boolean not null default false,
  audit_retention_years jsonb not null default '{"commerce":7,"default":2}',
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
  updated_at timestamptz not null default now()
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
create function private.bootstrap_club(settings jsonb, admin_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  merged public.club_settings;
begin
  perform private.begin_rpc('bootstrap_club');
  if not exists (select 1 from auth.users u where u.id = admin_user_id) then
    perform private.raise_error('NOT_FOUND', 'Admin user does not exist in auth.users.');
  end if;
  merged := jsonb_populate_record(
    null::public.club_settings,
    (select to_jsonb(s) from public.club_settings s) || coalesce(settings, '{}'::jsonb));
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
    require_membership_for_selection = merged.require_membership_for_selection;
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
