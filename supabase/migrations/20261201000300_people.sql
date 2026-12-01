-- Identity & capabilities (this migration's capabilities half; people/players arrive later in the file set).
-- Roles are independent capabilities: admin implies all; coach does NOT imply scorer/shop; scorer does NOT imply shop.

create table public.user_roles (
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.capability not null,
  granted_by uuid references auth.users(id) on delete set null,
  granted_at timestamptz not null default now(),
  primary key (user_id, role)
);
create index user_roles_granted_by_idx on public.user_roles (granted_by);
alter table public.user_roles enable row level security;

-- Effective capability check for the calling JWT. Takes no user argument (P1-10).
create function private.has_capability(role public.capability)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  mfa_ok boolean;
begin
  if uid is null then
    return false;
  end if;
  select coalesce(not s.require_admin_mfa, true) or coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2'
    into mfa_ok from public.club_settings s;
  mfa_ok := coalesce(mfa_ok, false);
  if has_capability.role in ('admin','shop') and not mfa_ok then
    return false;
  end if;
  -- The admin row implies every capability, but only while its own MFA requirement is met.
  return exists (
    select 1 from public.user_roles ur
     where ur.user_id = uid
       and (ur.role = has_capability.role or (ur.role = 'admin' and mfa_ok)));
end;
$$;

-- Raw role rows for the caller, ignoring MFA (used by audit).
create function private.my_roles()
returns public.capability[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(ur.role order by ur.role), '{}'::public.capability[])
    from public.user_roles ur where ur.user_id = (select auth.uid());
$$;

-- Effective capabilities (MFA applied; admin expands to all).
create function public.my_capabilities()
returns public.capability[]
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(array_agg(c order by c), '{}'::public.capability[])
    from unnest(enum_range(null::public.capability)) c
   where (select private.has_capability(c));
$$;

create function private.protect_last_admin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.role = 'admin' then
    -- Serialise concurrent admin removals so two admins cannot revoke each other.
    perform pg_advisory_xact_lock(hashtext('user_roles_admin'));
  end if;
  if old.role = 'admin' and (tg_op = 'DELETE' or new.role <> 'admin' or new.user_id <> old.user_id)
     and not exists (select 1 from public.user_roles ur
                      where ur.role = 'admin' and ur.user_id <> old.user_id) then
    perform private.raise_error('LAST_ADMIN', 'The club must keep at least one admin.');
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;
create trigger user_roles_protect_last_admin before update or delete on public.user_roles
  for each row execute function private.protect_last_admin();

create function private.grant_role_impl(target_user uuid, target_role public.capability)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.begin_rpc('grant_role');
  if (select auth.uid()) is null then
    perform private.raise_error('NOT_AUTHENTICATED', 'Sign in required.');
  end if;
  if not private.has_capability('admin') then
    perform private.raise_error('FORBIDDEN', 'Only admins can grant roles.');
  end if;
  perform private.assert_writable();
  if not exists (select 1 from auth.users u where u.id = target_user) then
    perform private.raise_error('NOT_FOUND', 'User not found.');
  end if;
  insert into public.user_roles (user_id, role, granted_by)
  values (target_user, target_role, (select auth.uid()))
  on conflict (user_id, role) do nothing;
end;
$$;

create function private.revoke_role_impl(target_user uuid, target_role public.capability)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.begin_rpc('revoke_role');
  if (select auth.uid()) is null then
    perform private.raise_error('NOT_AUTHENTICATED', 'Sign in required.');
  end if;
  if not private.has_capability('admin') then
    perform private.raise_error('FORBIDDEN', 'Only admins can revoke roles.');
  end if;
  perform private.assert_writable();
  delete from public.user_roles where user_id = target_user and role = target_role;
end;
$$;

create function public.grant_role(user_id uuid, role public.capability)
returns void language sql security invoker set search_path = ''
as $$ select private.grant_role_impl(user_id, role); $$;
create function public.revoke_role(user_id uuid, role public.capability)
returns void language sql security invoker set search_path = ''
as $$ select private.revoke_role_impl(user_id, role); $$;

grant execute on function private.has_capability(public.capability) to anon, authenticated, service_role;
grant execute on function private.my_roles() to authenticated, service_role;
grant execute on function private.grant_role_impl(uuid, public.capability) to authenticated;
grant execute on function private.revoke_role_impl(uuid, public.capability) to authenticated;
grant execute on function public.my_capabilities() to authenticated;
grant execute on function public.grant_role(uuid, public.capability) to authenticated;
grant execute on function public.revoke_role(uuid, public.capability) to authenticated;

grant select on public.user_roles to authenticated;
grant select, insert, update, delete on public.user_roles to service_role;
create policy user_roles_select on public.user_roles for select to authenticated
  using (user_id = (select auth.uid()) or (select private.has_capability('admin')));

-- club_settings: admin update, blocked while suspended.
grant update on public.club_settings to authenticated;
create policy club_settings_update on public.club_settings for update to authenticated
  using ((select private.has_capability('admin')) and (select private.club_writable()))
  with check ((select private.has_capability('admin')) and (select private.club_writable()));

-- Reference data writes: admin all four; coach also competitions.
grant insert, update, delete on public.seasons to authenticated;
create policy seasons_insert on public.seasons for insert to authenticated with check ((select private.has_capability('admin')) and (select private.club_writable()));
create policy seasons_update on public.seasons for update to authenticated using ((select private.has_capability('admin')) and (select private.club_writable())) with check ((select private.has_capability('admin')) and (select private.club_writable()));
create policy seasons_delete on public.seasons for delete to authenticated using ((select private.has_capability('admin')) and (select private.club_writable()));
grant insert, update, delete on public.grounds to authenticated;
create policy grounds_insert on public.grounds for insert to authenticated with check ((select private.has_capability('admin')) and (select private.club_writable()));
create policy grounds_update on public.grounds for update to authenticated using ((select private.has_capability('admin')) and (select private.club_writable())) with check ((select private.has_capability('admin')) and (select private.club_writable()));
create policy grounds_delete on public.grounds for delete to authenticated using ((select private.has_capability('admin')) and (select private.club_writable()));
grant insert, update, delete on public.opponents to authenticated;
create policy opponents_insert on public.opponents for insert to authenticated with check ((select private.has_capability('admin')) and (select private.club_writable()));
create policy opponents_update on public.opponents for update to authenticated using ((select private.has_capability('admin')) and (select private.club_writable())) with check ((select private.has_capability('admin')) and (select private.club_writable()));
create policy opponents_delete on public.opponents for delete to authenticated using ((select private.has_capability('admin')) and (select private.club_writable()));
grant insert, update, delete on public.competitions to authenticated;
create policy competitions_insert on public.competitions for insert to authenticated with check (((select private.has_capability('admin')) or (select private.has_capability('coach'))) and (select private.club_writable()));
create policy competitions_update on public.competitions for update to authenticated using (((select private.has_capability('admin')) or (select private.has_capability('coach'))) and (select private.club_writable())) with check (((select private.has_capability('admin')) or (select private.has_capability('coach'))) and (select private.club_writable()));
create policy competitions_delete on public.competitions for delete to authenticated using (((select private.has_capability('admin')) or (select private.has_capability('coach'))) and (select private.club_writable()));

-- bootstrap_club now also grants the admin role.
create or replace function private.bootstrap_club(settings jsonb, admin_user_id uuid)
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
  insert into public.user_roles (user_id, role, granted_by)
  values (admin_user_id, 'admin', admin_user_id)
  on conflict (user_id, role) do nothing;
end;
$$;

-- ══ People: players, private details, guardians, consents ═══════════════════════════════════════════
-- players holds public identity only. PII (email/phone/DOB/medical) lives in player_private (P1-3).

create table public.players (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users(id) on delete set null,
  first_name text not null check (btrim(first_name) <> ''),
  last_name text not null check (btrim(last_name) <> ''),
  is_junior boolean not null default false,
  batting_style text,
  bowling_style text,
  playing_role text,
  jersey_number int check (jersey_number is null or jersey_number between 0 and 999),
  is_active boolean not null default true,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- user_id is already indexed by its UNIQUE constraint.
create trigger players_set_updated_at before update on public.players
  for each row execute function private.set_updated_at();
alter table public.players enable row level security;

create table public.player_private (
  player_id uuid primary key references public.players(id) on delete cascade,
  email text,
  phone text,
  date_of_birth date,
  emergency_contact_name text,
  emergency_contact_phone text,
  medical_notes text
);
alter table public.player_private enable row level security;

create table public.player_guardians (
  guardian_user_id uuid not null references auth.users(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  relationship text not null default 'parent' check (relationship in ('parent','guardian','other')),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  primary key (guardian_user_id, player_id)
);
create index player_guardians_player_idx on public.player_guardians (player_id);
create index player_guardians_created_by_idx on public.player_guardians (created_by);
create trigger player_guardians_set_created_by before insert on public.player_guardians
  for each row execute function private.set_created_by();
alter table public.player_guardians enable row level security;

create table public.consents (
  id uuid primary key default gen_random_uuid(),
  subject_player_id uuid not null references public.players(id) on delete cascade,
  given_by_user_id uuid references auth.users(id) on delete set null,
  kind text not null check (kind in ('privacy_notice','guardian_consent','photo','marketing')),
  version text not null check (btrim(version) <> ''),
  given_at timestamptz not null default now(),
  withdrawn_at timestamptz
);
create index consents_subject_idx on public.consents (subject_player_id);
create index consents_given_by_idx on public.consents (given_by_user_id);
alter table public.consents enable row level security;

-- Consents are append-only evidence: the only permitted change is stamping withdrawn_at once.
create function private.consents_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.id, new.subject_player_id, new.given_by_user_id, new.kind, new.version, new.given_at)
       is distinct from (old.id, old.subject_player_id, old.given_by_user_id, old.kind, old.version, old.given_at)
     or (old.withdrawn_at is not null and new.withdrawn_at is distinct from old.withdrawn_at) then
    raise exception using errcode = 'P0001', message = 'INVALID_INPUT', detail = 'Consents can only be withdrawn.';
  end if;
  return new;
end;
$$;
create trigger consents_immutable before update on public.consents
  for each row execute function private.consents_immutable();

-- Every player gets a (possibly empty) private row so owners only ever UPDATE it.
create function private.create_player_private()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.player_private (player_id) values (new.id) on conflict do nothing;
  return new;
end;
$$;
create trigger players_create_private after insert on public.players
  for each row execute function private.create_player_private();

-- Scope helpers. guardian_player_ids = READ scope (own + every dependant, even once claimed).
-- actable_player_ids = ACT scope (own + dependants that are still unclaimed). Semantics as old migration 035.
create function private.current_player_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.id from public.players p where p.user_id = (select auth.uid());
$$;

create function private.guardian_player_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.id from public.players p where p.user_id = (select auth.uid())
  union
  select pg.player_id from public.player_guardians pg where pg.guardian_user_id = (select auth.uid());
$$;

create function private.actable_player_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.id from public.players p where p.user_id = (select auth.uid())
  union
  select pg.player_id
    from public.player_guardians pg
    join public.players p on p.id = pg.player_id
   where pg.guardian_user_id = (select auth.uid()) and p.user_id is null;
$$;

-- public_players row source: the current squad, i.e. active, unarchived players only. Inactive players (e.g. a
-- dependant added by a guardian, which starts inactive until a coach/admin activates it) are never listed, so a
-- stranger cannot put a name on the public squad page. Design choice (anon): anon has NO privilege on
-- public.players at all, so
-- the security_invoker view reads through this SECURITY DEFINER set-returning function, which applies
-- the club's junior_display rule at read time and never returns last names / PII of juniors beyond the rule.
-- (Column-level grants would not work: the view needs first/last name, which anon must not read directly.)
create function private.public_players_rows()
returns table (
  id uuid, display_name text, is_junior boolean, playing_role text,
  batting_style text, bowling_style text, jersey_number int, is_active boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with s as (select junior_display from public.club_settings limit 1)
  select p.id,
         case when p.is_junior and (select junior_display from s) = 'first_name_initial'
                then p.first_name || ' ' || left(p.last_name, 1) || '.'
              else p.first_name || ' ' || p.last_name end,
         p.is_junior, p.playing_role, p.batting_style, p.bowling_style, p.jersey_number, p.is_active
    from public.players p
   where p.archived_at is null
     and p.is_active
     and not (p.is_junior and (select junior_display from s) = 'hidden');
$$;

create view public.public_players with (security_invoker = true) as
  select id, display_name, is_junior, playing_role, batting_style, bowling_style, jersey_number, is_active
    from private.public_players_rows();

grant execute on function private.public_players_rows() to anon, authenticated, service_role;
grant execute on function private.current_player_id() to authenticated, service_role;
grant execute on function private.guardian_player_ids() to authenticated, service_role;
grant execute on function private.actable_player_ids() to authenticated, service_role;
grant select on public.public_players to anon, authenticated, service_role;

-- players: authenticated reads all rows staff/self/guardian may see, plus active ADULT squad rows;
-- juniors reach other users only through public_players (junior display rule). No delete: archive instead.
grant select on public.players to authenticated;
grant insert (first_name, last_name, is_junior, batting_style, bowling_style, playing_role, jersey_number, is_active, archived_at)
  on public.players to authenticated;
grant update (first_name, last_name, is_junior, batting_style, bowling_style, playing_role, jersey_number, is_active, archived_at)
  on public.players to authenticated;
grant select, insert, update, delete on public.players to service_role;
create policy players_select on public.players for select to authenticated
  using ((select private.has_capability('admin')) or (select private.has_capability('coach'))
         or id in (select private.guardian_player_ids())
         or (is_active and archived_at is null and not is_junior));
create policy players_insert on public.players for insert to authenticated
  with check (((select private.has_capability('admin')) or (select private.has_capability('coach')))
              and (select private.club_writable())
              and (not is_junior or (select private.feature_enabled('juniors'))));
create policy players_update on public.players for update to authenticated
  using (((select private.has_capability('admin')) or (select private.has_capability('coach')))
         and (select private.club_writable()))
  with check (((select private.has_capability('admin')) or (select private.has_capability('coach')))
              and (select private.club_writable())
              and (not is_junior or (select private.feature_enabled('juniors'))));

-- player_private: read self/guardians/coach/admin; write actable ids (own + unclaimed dependants) and admin.
grant select, insert on public.player_private to authenticated;
grant update (email, phone, date_of_birth, emergency_contact_name, emergency_contact_phone, medical_notes)
  on public.player_private to authenticated;
grant select, insert, update, delete on public.player_private to service_role;
create policy player_private_select on public.player_private for select to authenticated
  using (player_id in (select private.guardian_player_ids())
         or (select private.has_capability('coach')) or (select private.has_capability('admin')));
create policy player_private_insert on public.player_private for insert to authenticated
  with check ((select private.has_capability('admin')) and (select private.club_writable()));
create policy player_private_update on public.player_private for update to authenticated
  using ((player_id in (select private.actable_player_ids()) or (select private.has_capability('admin')))
         and (select private.club_writable()))
  with check ((player_id in (select private.actable_player_ids()) or (select private.has_capability('admin')))
              and (select private.club_writable()));

-- player_guardians: read own links (coach/admin read all); admin writes. Normal creation via add_dependant().
grant select on public.player_guardians to authenticated;
grant insert, delete on public.player_guardians to authenticated;
grant update (relationship) on public.player_guardians to authenticated;
grant select, insert, update, delete on public.player_guardians to service_role;
create policy player_guardians_select on public.player_guardians for select to authenticated
  using (guardian_user_id = (select auth.uid())
         or (select private.has_capability('coach')) or (select private.has_capability('admin')));
create policy player_guardians_insert on public.player_guardians for insert to authenticated
  with check ((select private.has_capability('admin')) and (select private.club_writable()));
create policy player_guardians_update on public.player_guardians for update to authenticated
  using ((select private.has_capability('admin')) and (select private.club_writable()))
  with check ((select private.has_capability('admin')) and (select private.club_writable()));
create policy player_guardians_delete on public.player_guardians for delete to authenticated
  using ((select private.has_capability('admin')) and (select private.club_writable()));

-- consents: read-only to clients; all writes via RPC.
grant select on public.consents to authenticated;
grant select, insert, update, delete on public.consents to service_role;
create policy consents_select on public.consents for select to authenticated
  using (subject_player_id in (select private.guardian_player_ids())
         or given_by_user_id = (select auth.uid())
         or (select private.has_capability('coach')) or (select private.has_capability('admin')));

-- Validation for BOTH write paths (RPC and the column-granted direct UPDATE).
create function private.validate_player_private()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  junior boolean;
begin
  if new.email is not null and (length(new.email) > 254 or new.email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then
    perform private.raise_error('INVALID_INPUT', 'Invalid email address.');
  end if;
  if new.phone is not null and new.phone !~ '^[0-9+()./ -]{3,32}$' then
    perform private.raise_error('INVALID_INPUT', 'Invalid phone number.');
  end if;
  if new.emergency_contact_phone is not null and new.emergency_contact_phone !~ '^[0-9+()./ -]{3,32}$' then
    perform private.raise_error('INVALID_INPUT', 'Invalid emergency contact phone number.');
  end if;
  if length(coalesce(new.emergency_contact_name, '')) > 200 or length(coalesce(new.medical_notes, '')) > 4000 then
    perform private.raise_error('INVALID_INPUT', 'Text value too long.');
  end if;
  if new.date_of_birth is not null
     and (tg_op = 'INSERT' or new.date_of_birth is distinct from old.date_of_birth) then
    if new.date_of_birth > current_date then
      perform private.raise_error('INVALID_INPUT', 'Date of birth cannot be in the future.');
    end if;
    select p.is_junior into junior from public.players p where p.id = new.player_id;
    if coalesce(junior, false) and new.date_of_birth <= current_date - interval '18 years'
       and not (private.has_capability('admin') or private.has_capability('coach'))
       and coalesce(current_setting('request.jwt.claims', true), '') <> '' then
      perform private.raise_error('INVALID_INPUT', 'A junior must be under 18.');
    end if;
  end if;
  return new;
end;
$$;
create trigger player_private_validate before insert or update on public.player_private
  for each row execute function private.validate_player_private();

-- RPCs ─────────────────────────────────────────────────────────────────────────────────────────────
create function private.add_dependant_impl(first_name text, last_name text, date_of_birth date, relationship text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  pid uuid;
begin
  perform private.begin_rpc('add_dependant');
  if uid is null then
    perform private.raise_error('NOT_AUTHENTICATED', 'Sign in required.');
  end if;
  perform private.assert_writable('juniors');
  if coalesce(btrim(first_name), '') = '' or coalesce(btrim(last_name), '') = '' then
    perform private.raise_error('INVALID_INPUT', 'First and last name are required.');
  end if;
  if date_of_birth is null or date_of_birth > current_date or date_of_birth <= current_date - interval '18 years' then
    perform private.raise_error('INVALID_INPUT', 'A dependant must be under 18.');
  end if;
  if relationship is null or relationship not in ('parent','guardian','other') then
    perform private.raise_error('INVALID_INPUT', 'Relationship must be parent, guardian or other.');
  end if;
  -- Signup is open, so cap what one account can add (serialised per guardian so the cap holds under races).
  perform pg_advisory_xact_lock(hashtextextended('add_dependant:' || uid::text, 0));
  if (select count(*) from public.player_guardians g where g.guardian_user_id = uid) >= 10 then
    perform private.raise_error('INVALID_INPUT', 'A guardian can add at most 10 dependants.');
  end if;
  -- A new dependant starts INACTIVE: not on public_players, not selectable, not notified, until a coach or admin
  -- activates it (players.is_active update). The guardian still sees and edits it (guardian_player_ids).
  insert into public.players (first_name, last_name, is_junior, is_active)
  values (btrim(first_name), btrim(last_name), true, false) returning id into pid;
  update public.player_private set date_of_birth = add_dependant_impl.date_of_birth where player_id = pid;
  insert into public.player_guardians (guardian_user_id, player_id, relationship)
  values (uid, pid, relationship);
  return pid;
end;
$$;

create function private.update_my_player_private_impl(player_id uuid, patch jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  k text;
begin
  perform private.begin_rpc('update_my_player_private');
  if (select auth.uid()) is null then
    perform private.raise_error('NOT_AUTHENTICATED', 'Sign in required.');
  end if;
  perform private.assert_writable();
  if patch is null or jsonb_typeof(patch) <> 'object' then
    perform private.raise_error('INVALID_INPUT', 'patch must be a JSON object.');
  end if;
  if not exists (select 1 from private.actable_player_ids() a(id) where a.id = update_my_player_private_impl.player_id) then
    perform private.raise_error('FORBIDDEN', 'You cannot edit this player.');
  end if;
  for k in select jsonb_object_keys(patch) loop
    if k not in ('email','phone','date_of_birth','emergency_contact_name','emergency_contact_phone','medical_notes') then
      perform private.raise_error('INVALID_INPUT', 'Unknown field: ' || k);
    end if;
    if jsonb_typeof(patch -> k) not in ('string','null') then
      perform private.raise_error('INVALID_INPUT', 'Field ' || k || ' must be a string or null.');
    end if;
  end loop;
  begin
    update public.player_private pp set
      email = case when patch ? 'email' then patch ->> 'email' else pp.email end,
      phone = case when patch ? 'phone' then patch ->> 'phone' else pp.phone end,
      date_of_birth = case when patch ? 'date_of_birth' then (patch ->> 'date_of_birth')::date else pp.date_of_birth end,
      emergency_contact_name = case when patch ? 'emergency_contact_name' then patch ->> 'emergency_contact_name' else pp.emergency_contact_name end,
      emergency_contact_phone = case when patch ? 'emergency_contact_phone' then patch ->> 'emergency_contact_phone' else pp.emergency_contact_phone end,
      medical_notes = case when patch ? 'medical_notes' then patch ->> 'medical_notes' else pp.medical_notes end
    where pp.player_id = update_my_player_private_impl.player_id;
  exception when invalid_datetime_format or datetime_field_overflow or invalid_text_representation then
    perform private.raise_error('INVALID_INPUT', 'Invalid date of birth.');
  end;
end;
$$;

create function private.give_consent_impl(player_id uuid, kind text, version text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.begin_rpc('give_consent');
  if (select auth.uid()) is null then
    perform private.raise_error('NOT_AUTHENTICATED', 'Sign in required.');
  end if;
  perform private.assert_writable();
  if kind is null or kind not in ('privacy_notice','guardian_consent','photo','marketing')
     or coalesce(btrim(version), '') = '' then
    perform private.raise_error('INVALID_INPUT', 'Unknown consent kind or missing version.');
  end if;
  if not exists (select 1 from private.actable_player_ids() a(id) where a.id = give_consent_impl.player_id) then
    perform private.raise_error('FORBIDDEN', 'You cannot give consent for this player.');
  end if;
  insert into public.consents (subject_player_id, given_by_user_id, kind, version)
  values (player_id, (select auth.uid()), kind, version);
end;
$$;

-- Deliberately no assert_writable: consent withdrawal (POPIA) works while the club is suspended.
create function private.withdraw_consent_impl(consent_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.consents;
begin
  perform private.begin_rpc('withdraw_consent');
  if (select auth.uid()) is null then
    perform private.raise_error('NOT_AUTHENTICATED', 'Sign in required.');
  end if;
  select * into c from public.consents x where x.id = withdraw_consent_impl.consent_id;
  if not found or not (
       c.given_by_user_id = (select auth.uid())
       or c.subject_player_id in (select private.actable_player_ids())) then
    perform private.raise_error('NOT_FOUND', 'Consent not found.');
  end if;
  update public.consents set withdrawn_at = now() where id = c.id and withdrawn_at is null;
end;
$$;

create function public.add_dependant(first_name text, last_name text, date_of_birth date, relationship text)
returns uuid language sql security invoker set search_path = ''
as $$ select private.add_dependant_impl(first_name, last_name, date_of_birth, relationship); $$;
create function public.update_my_player_private(player_id uuid, patch jsonb)
returns void language sql security invoker set search_path = ''
as $$ select private.update_my_player_private_impl(player_id, patch); $$;
create function public.give_consent(player_id uuid, kind text, version text)
returns void language sql security invoker set search_path = ''
as $$ select private.give_consent_impl(player_id, kind, version); $$;
create function public.withdraw_consent(consent_id uuid)
returns void language sql security invoker set search_path = ''
as $$ select private.withdraw_consent_impl(consent_id); $$;

grant execute on function private.add_dependant_impl(text, text, date, text) to authenticated;
grant execute on function private.update_my_player_private_impl(uuid, jsonb) to authenticated;
grant execute on function private.give_consent_impl(uuid, text, text) to authenticated;
grant execute on function private.withdraw_consent_impl(uuid) to authenticated;
grant execute on function public.add_dependant(text, text, date, text) to authenticated;
grant execute on function public.update_my_player_private(uuid, jsonb) to authenticated;
grant execute on function public.give_consent(uuid, text, text) to authenticated;
grant execute on function public.withdraw_consent(uuid) to authenticated;

-- ══ Profile claims ═════════════════════════════════════════════════════════════════════════════════
-- A claim links a login to an existing players row, reviewed by an admin. Clients never write this table:
-- status is forced to 'pending' inside submit_claim (no status parameter), approval is admin-only.

create table public.player_claims (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.players(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  claimant_email text not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected','cancelled')),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  note text check (note is null or length(note) <= 500),
  created_at timestamptz not null default now()
);
create unique index player_claims_one_pending_idx on public.player_claims (player_id) where status = 'pending';
create index player_claims_user_idx on public.player_claims (user_id);
create unique index player_claims_one_pending_per_user_idx on public.player_claims (user_id) where status = 'pending';
create index player_claims_reviewed_by_idx on public.player_claims (reviewed_by);
alter table public.player_claims enable row level security;

grant select on public.player_claims to authenticated;
grant select, insert, update, delete on public.player_claims to service_role;
create policy player_claims_select on public.player_claims for select to authenticated
  using (user_id = (select auth.uid()) or (select private.has_capability('admin')));

-- A junior can only be claimed by the person a linked guardian invited by email (one active invite per player).
create table public.player_claim_invites (
  player_id uuid primary key references public.players(id) on delete cascade,
  invitee_email text not null check (invitee_email = lower(invitee_email)),
  invited_by uuid references auth.users(id) on delete set null,
  invited_at timestamptz not null default now()
);
create index player_claim_invites_invited_by_idx on public.player_claim_invites (invited_by);
alter table public.player_claim_invites enable row level security;

grant select on public.player_claim_invites to authenticated;
grant select, insert, update, delete on public.player_claim_invites to service_role;
create policy player_claim_invites_select on public.player_claim_invites for select to authenticated
  using (player_id in (select private.actable_player_ids()) or (select private.has_capability('admin')));

-- Notification stub: Task 13 replaces the body with the real notification insert.
create function private.notify(user_id uuid, type text, title text, body text, data jsonb, idempotency_key text)
returns void
language sql
security definer
set search_path = ''
as $$
  select where false and (user_id, type, title, body, data, idempotency_key) is not null;
$$;

create function private.invite_dependant_claim_impl(player_id uuid, invitee_email text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  em text := lower(btrim(coalesce(invitee_email, '')));
begin
  perform private.begin_rpc('invite_dependant_claim');
  if uid is null then
    perform private.raise_error('NOT_AUTHENTICATED', 'Sign in required.');
  end if;
  perform private.assert_writable();
  if length(em) > 254 or em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    perform private.raise_error('INVALID_INPUT', 'Invalid email address.');
  end if;
  if em = lower(coalesce((select auth.email()), '')) then
    perform private.raise_error('INVALID_INPUT', 'Invite someone other than yourself.');
  end if;
  if not exists (
    select 1 from public.player_guardians pg
      join public.players p on p.id = pg.player_id
     where pg.guardian_user_id = uid and pg.player_id = invite_dependant_claim_impl.player_id
       and p.is_junior and p.user_id is null) then
    perform private.raise_error('FORBIDDEN', 'Only a guardian of an unclaimed junior can invite a claim.');
  end if;
  insert into public.player_claim_invites (player_id, invitee_email, invited_by)
  values (invite_dependant_claim_impl.player_id, em, uid)
  on conflict on constraint player_claim_invites_pkey do update
    set invitee_email = excluded.invitee_email, invited_by = excluded.invited_by, invited_at = now();
end;
$$;

create function private.submit_claim_impl(player_id uuid, note text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  em text := lower(coalesce((select auth.email()), ''));
  p public.players;
  cid uuid;
begin
  perform private.begin_rpc('submit_claim');
  if uid is null then
    perform private.raise_error('NOT_AUTHENTICATED', 'Sign in required.');
  end if;
  perform private.assert_writable();
  if length(coalesce(note, '')) > 500 then
    perform private.raise_error('INVALID_INPUT', 'Note too long.');
  end if;
  select * into p from public.players x
   where x.id = submit_claim_impl.player_id and x.archived_at is null;
  if not found then
    perform private.raise_error('NOT_FOUND', 'Player not found.');
  end if;
  if p.user_id is not null or exists (select 1 from public.players x where x.user_id = uid) then
    perform private.raise_error('CLAIM_EXISTS', 'This player or account is already linked.');
  end if;
  if exists (select 1 from public.player_guardians g where g.player_id = p.id and g.guardian_user_id = uid) then
    perform private.raise_error('FORBIDDEN', 'Guardians cannot claim their own dependant.');
  end if;
  if p.is_junior and not exists (
    select 1 from public.player_claim_invites i where i.player_id = p.id and i.invitee_email = em) then
    perform private.raise_error('FORBIDDEN', 'Juniors can only be claimed by the person their guardian invited.');
  end if;
  if exists (select 1 from public.player_claims c
              where c.status = 'pending' and (c.player_id = p.id or c.user_id = uid)) then
    perform private.raise_error('CLAIM_EXISTS', 'This player or account already has a pending claim.');
  end if;
  begin
    insert into public.player_claims (player_id, user_id, claimant_email, status, note)
    values (p.id, uid, em, 'pending', nullif(btrim(note), ''))
    returning id into cid;
  exception when unique_violation then
    perform private.raise_error('CLAIM_EXISTS', 'This player or account already has a pending claim.');
  end;
  return cid;
end;
$$;

create function private.cancel_claim_impl(claim_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.player_claims;
begin
  perform private.begin_rpc('cancel_claim');
  if (select auth.uid()) is null then
    perform private.raise_error('NOT_AUTHENTICATED', 'Sign in required.');
  end if;
  perform private.assert_writable();
  select * into c from public.player_claims x
   where x.id = cancel_claim_impl.claim_id and x.user_id = (select auth.uid()) for update;
  if not found then
    perform private.raise_error('NOT_FOUND', 'Claim not found.');
  end if;
  if c.status <> 'pending' then
    perform private.raise_error('INVALID_TRANSITION', 'Only a pending claim can be cancelled.');
  end if;
  update public.player_claims set status = 'cancelled' where id = c.id;
end;
$$;

create function private.review_claim_impl(claim_id uuid, approve boolean, note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  c public.player_claims;
  p public.players;
begin
  perform private.begin_rpc('review_claim');
  if uid is null then
    perform private.raise_error('NOT_AUTHENTICATED', 'Sign in required.');
  end if;
  if not private.has_capability('admin') then
    perform private.raise_error('FORBIDDEN', 'Admin only.');
  end if;
  perform private.assert_writable();
  if approve is null or length(coalesce(note, '')) > 500 then
    perform private.raise_error('INVALID_INPUT', 'approve is required and note must be at most 500 characters.');
  end if;
  select * into c from public.player_claims x where x.id = review_claim_impl.claim_id for update;
  if not found then
    perform private.raise_error('NOT_FOUND', 'Claim not found.');
  end if;
  if c.status <> 'pending' then
    perform private.raise_error('INVALID_TRANSITION', 'Claim is not pending.');
  end if;
  if approve then
    select * into p from public.players x where x.id = c.player_id for update;
    if p.user_id is not null or exists (select 1 from public.players x where x.user_id = c.user_id) then
      perform private.raise_error('CLAIM_EXISTS', 'Player or claimant is already linked.');
    end if;
    update public.players set user_id = c.user_id where id = c.player_id;
    delete from public.player_claim_invites where player_id = c.player_id;
  end if;
  update public.player_claims
     set status = case when approve then 'approved' else 'rejected' end,
         reviewed_by = uid, reviewed_at = now(), note = coalesce(nullif(btrim(review_claim_impl.note), ''), player_claims.note)
   where id = c.id;
  perform private.notify(c.user_id, 'claim_reviewed',
    case when approve then 'Profile claim approved' else 'Profile claim rejected' end,
    case when approve then 'Your profile claim was approved.' else 'Your profile claim was not approved.' end,
    jsonb_build_object('claim_id', c.id, 'player_id', c.player_id, 'approved', approve),
    'claim_reviewed:' || c.id::text);
end;
$$;

create function public.submit_claim(player_id uuid, note text)
returns uuid language sql security invoker set search_path = ''
as $$ select private.submit_claim_impl(player_id, note); $$;
create function public.cancel_claim(claim_id uuid)
returns void language sql security invoker set search_path = ''
as $$ select private.cancel_claim_impl(claim_id); $$;
create function public.review_claim(claim_id uuid, approve boolean, note text)
returns void language sql security invoker set search_path = ''
as $$ select private.review_claim_impl(claim_id, approve, note); $$;
create function public.invite_dependant_claim(player_id uuid, invitee_email text)
returns void language sql security invoker set search_path = ''
as $$ select private.invite_dependant_claim_impl(player_id, invitee_email); $$;

grant execute on function private.submit_claim_impl(uuid, text) to authenticated;
grant execute on function private.cancel_claim_impl(uuid) to authenticated;
grant execute on function private.review_claim_impl(uuid, boolean, text) to authenticated;
grant execute on function private.invite_dependant_claim_impl(uuid, text) to authenticated;
grant execute on function public.submit_claim(uuid, text) to authenticated;
grant execute on function public.cancel_claim(uuid) to authenticated;
grant execute on function public.review_claim(uuid, boolean, text) to authenticated;
grant execute on function public.invite_dependant_claim(uuid, text) to authenticated;
