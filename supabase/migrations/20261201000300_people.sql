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
