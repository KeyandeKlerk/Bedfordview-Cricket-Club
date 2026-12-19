-- Learner import (roadmap 3.3): an admin adds a school's learners and squads from a spreadsheet, and each guardian
-- confirms by email. Until a guardian agrees the learner is hidden from visitors (players.awaiting_consent), whatever
-- club_settings.junior_display says; staff see and pick them as usual.

-- ══ Waiting for a guardian ════════════════════════════════════════════════════════════════════════
alter table public.players add column awaiting_consent boolean not null default false;
comment on column public.players.awaiting_consent is
  'Imported junior whose guardian has not agreed yet: shown to visitors as "Junior player". Set by import_learners, cleared by a guardian_consent. No client may write it.';
grant select (awaiting_consent) on public.players to authenticated;

-- One open invitation per learner; the row goes when the guardian accepts. Matched to an account by its confirmed address.
create table public.guardian_invites (
  player_id uuid primary key references public.players(id) on delete cascade,
  invitee_email text not null check (invitee_email = lower(invitee_email)),
  invited_by uuid references auth.users(id) on delete set null,
  invited_at timestamptz not null default now(),
  emailed_at timestamptz,
  declined_at timestamptz
);
create index guardian_invites_invited_by_idx on public.guardian_invites (invited_by);
create index guardian_invites_email_idx on public.guardian_invites (invitee_email);
alter table public.guardian_invites enable row level security;
grant select on public.guardian_invites to authenticated;
grant select, insert, update, delete on public.guardian_invites to service_role;
create policy guardian_invites_select on public.guardian_invites for select to authenticated
  using ((select private.has_capability('admin')));

-- Any way a guardian gives consent ends the wait.
create function private.consent_ends_wait()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.players p set awaiting_consent = false where p.id = new.subject_player_id and p.awaiting_consent;
  delete from public.guardian_invites i where i.player_id = new.subject_player_id;
  return null;
end;
$$;
revoke all on function private.consent_ends_wait() from public;
create trigger consents_end_wait after insert on public.consents
  for each row when (new.kind = 'guardian_consent') execute function private.consent_ends_wait();

-- A waiting child would become public as an "adult": only an admin may correct the flag (no-one signed in = a job or erasure).
create function private.players_waiting_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null and not private.has_capability('admin') then
    perform private.raise_error('FORBIDDEN', 'A guardian still has to agree: only an admin can mark this learner as an adult.');
  end if;
  return new;
end;
$$;
revoke all on function private.players_waiting_guard() from public;
create trigger players_waiting_guard before update of is_junior on public.players
  for each row when (old.awaiting_consent and old.is_junior and not new.is_junior) execute function private.players_waiting_guard();

-- ══ Visitors: a waiting learner is a hidden junior (only that condition is new in these) ═══════════
CREATE OR REPLACE FUNCTION private.public_players_rows()
 RETURNS TABLE(id uuid, display_name text, is_junior boolean, playing_role text, batting_style text, bowling_style text, jersey_number integer, is_active boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with s as (select junior_display from public.club_settings limit 1)
  select p.id,
         case when p.is_junior and (select junior_display from s) = 'first_name_initial'
                then p.first_name || ' ' || left(p.last_name, 1) || '.'
              else p.first_name || ' ' || p.last_name end,
         p.is_junior, p.playing_role, p.batting_style, p.bowling_style, p.jersey_number, p.is_active
    from public.players p
   where p.archived_at is null
     and p.is_active
     and not (p.is_junior and ((select junior_display from s) = 'hidden' or p.awaiting_consent));
$function$;

CREATE OR REPLACE FUNCTION private.player_names_rows()
 RETURNS TABLE(id uuid, display_name text, is_junior boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with s as (select junior_display from public.club_settings limit 1)
  select p.id,
         case when p.is_junior and (select junior_display from s) = 'first_name_initial'
                then p.first_name || ' ' || left(p.last_name, 1) || '.'
              else p.first_name || ' ' || p.last_name end,
         p.is_junior
    from public.players p
   where not (p.is_junior and ((select junior_display from s) = 'hidden' or p.awaiting_consent))
     and ((p.is_active and p.archived_at is null)
          or exists (select 1 from public.match_players mp where mp.player_id = p.id));
$function$;

CREATE OR REPLACE FUNCTION private.public_match_players_rows()
 RETURNS TABLE(id uuid, match_id uuid, side team_side, player_id uuid, display_name text, batting_order integer, actual_batting_position integer, is_captain boolean, is_keeper boolean, is_substitute boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with s as (select junior_display from public.club_settings limit 1)
  select mp.id, mp.match_id, mp.side,
         case when p.is_junior and ((select junior_display from s) = 'hidden' or p.awaiting_consent) then null else mp.player_id end,
         case when mp.player_id is null then mp.display_name
              when p.is_junior and ((select junior_display from s) = 'hidden' or p.awaiting_consent) then 'Junior player'
              when p.is_junior and (select junior_display from s) = 'first_name_initial'
                then p.first_name || ' ' || left(p.last_name, 1) || '.'
              else p.first_name || ' ' || p.last_name end,
         mp.batting_order, mp.actual_batting_position, mp.is_captain, mp.is_keeper, mp.is_substitute
    from public.match_players mp
    left join public.players p on p.id = mp.player_id;
$function$;

CREATE OR REPLACE FUNCTION private.public_gallery_people_rows()
 RETURNS TABLE(photo_id uuid, album_id uuid, display_name text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with s as (select junior_display from public.club_settings limit 1)
  select t.photo_id, ph.album_id,
         case when p.is_junior and (select junior_display from s) = 'first_name_initial'
                then p.first_name || ' ' || left(p.last_name, 1) || '.'
              else p.first_name || ' ' || p.last_name end
    from public.gallery_photo_players t
    join public.gallery_photos ph on ph.id = t.photo_id
    join public.players p on p.id = t.player_id
   where private.gallery_photo_visible(t.photo_id)
     and not (p.is_junior and ((select junior_display from s) = 'hidden' or p.awaiting_consent));
$function$;

CREATE OR REPLACE FUNCTION private.public_selections_rows()
 RETURNS TABLE(match_id uuid, player_id uuid, status text, "position" integer, role text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select s.match_id,
         case when h.hidden then null else s.player_id end,
         s.status,
         case when h.hidden then null else s."position" end,
         s.role
    from public.selections s
    join public.players p on p.id = s.player_id
    cross join lateral (select p.is_junior and ((select c.junior_display from public.club_settings c limit 1) = 'hidden' or p.awaiting_consent) as hidden) h
   where s.announced_at is not null
     and p.archived_at is null;
$function$;

CREATE OR REPLACE FUNCTION private.gallery_player_cleared(pid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.players p
     where p.id = pid
       and p.archived_at is null
       and not (p.is_junior and (coalesce((select s.junior_display from public.club_settings s limit 1), 'first_name_initial') = 'hidden' or p.awaiting_consent))
       and exists (
         select 1 from public.consents c
          where c.subject_player_id = p.id and c.kind = 'photo' and c.withdrawn_at is null
            and c.given_at = (select max(c2.given_at) from public.consents c2
                               where c2.subject_player_id = p.id and c2.kind = 'photo')
            and (not p.is_junior
                 or exists (select 1 from public.player_guardians g
                             where g.player_id = p.id and g.guardian_user_id = c.given_by_user_id))));
$function$;


-- ══ Invitations ═══════════════════════════════════════════════════════════════════════════════════
create function private.assert_learner_admin()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    perform private.raise_error('NOT_AUTHENTICATED', 'Sign in required.');
  end if;
  perform private.assert_writable('juniors');
  if not private.has_capability('admin') then
    perform private.raise_error('FORBIDDEN', 'Only an admin can do this.');
  end if;
end;
$$;

-- One email to an address about every child still open for it. First names only. False when email is off.
create function private.email_guardian(addr text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  site text := rtrim(coalesce((private.email_config_active()).site_url, ''), '/');
  org text := coalesce((select s.name from public.club_settings s limit 1), '');
  names text[];
  hidden boolean;
  sent uuid;
begin
  select array_agg(p.first_name order by p.first_name), bool_and(p.awaiting_consent) into names, hidden
    from public.guardian_invites i join public.players p on p.id = i.player_id
   where i.invitee_email = addr and i.declined_at is null and p.archived_at is null and p.is_junior;
  if names is null then
    return false;
  end if;
  sent := private.enqueue_email(addr, org || ': please confirm ' || array_to_string(names, ', ', ''),
    'Hello' || E'\n\n' || org || ' has added ' || array_to_string(names, ', ', '') || ' for cricket and needs a parent or guardian to agree.'
      || E'\n\n1. Create an account, or sign in, with this email address (' || addr || '): ' || site || '/register'
      || E'\n2. Open Family on your dashboard and answer: ' || site || '/dashboard/family'
      || case when hidden then E'\n\nUntil you agree, visitors to the site do not see your child''s name.' else '' end
      || E'\n\nIf this is not about your child, you can say so there or ignore this email.'
      || private.email_footer('You get this email because ' || org || ' has this address as the contact for a parent or guardian.'),
    'guardian_invite');
  if sent is null then
    return false;
  end if;
  update public.guardian_invites i set emailed_at = now()
   where i.invitee_email = addr and i.declined_at is null;
  return true;
end;
$$;

create function private.valid_invite_email(addr text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  em text := lower(btrim(coalesce(addr, '')));
begin
  return case when length(em) <= 254 and em ~ '^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$' then em end;
end;
$$;

-- ══ Import ════════════════════════════════════════════════════════════════════════════════════════
-- learners: [{first_name, last_name, date_of_birth, team_id?, guardian_email?}]. All or none.
create function private.import_learners_impl(season_id uuid, learners jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  fn text;
  ln text;
  dob date;
  em text;
  tm public.teams;
  p public.players;
  addrs text[] := array[]::text[];
  a text;
  n_rows int;
  added int := 0;
  matched int := 0;
  squads int := 0;
  invited int := 0;
  emailed int := 0;
  new_squads jsonb := jsonb_build_object();
begin
  perform private.begin_rpc('import_learners');
  perform private.assert_learner_admin();
  if learners is null or jsonb_typeof(learners) <> 'array' or jsonb_array_length(learners) not between 1 and 500 then
    perform private.raise_error('INVALID_INPUT', 'Import between 1 and 500 people at a time.');
  end if;
  -- Two imports at once would not see each other's new people.
  perform pg_advisory_xact_lock(hashtextextended('import_learners', 0));

  for r in select x.value as v, x.ordinality as i from jsonb_array_elements(learners) with ordinality x loop
    fn := regexp_replace(btrim(coalesce(r.v ->> 'first_name', '')), '\s+', ' ', 'g');
    ln := regexp_replace(btrim(coalesce(r.v ->> 'last_name', '')), '\s+', ' ', 'g');
    if fn = '' or ln = '' or length(fn) > 100 or length(ln) > 100 then
      perform private.raise_error('INVALID_INPUT', 'Row ' || r.i || ': first name and surname are required.');
    end if;
    begin
      dob := (r.v ->> 'date_of_birth')::date;
    exception when others then
      dob := null;
    end;
    if dob is null or dob > current_date or dob < date '1900-01-01' then
      perform private.raise_error('INVALID_INPUT', 'Row ' || r.i || ': the date of birth is missing or wrong.');
    end if;
    em := null;
    if coalesce(btrim(r.v ->> 'guardian_email'), '') <> '' then
      em := private.valid_invite_email(r.v ->> 'guardian_email');
      if em is null then
        perform private.raise_error('INVALID_INPUT', 'Row ' || r.i || ': the guardian''s email address is wrong.');
      end if;
    end if;

    select x.* into p
      from public.players x join public.player_private pp on pp.player_id = x.id
     where x.archived_at is null
       and lower(regexp_replace(btrim(x.first_name), '\s+', ' ', 'g')) = lower(fn)
       and lower(regexp_replace(btrim(x.last_name), '\s+', ' ', 'g')) = lower(ln)
       -- No date on file: only a junior without an account can be this child, and only an adult this adult.
       and (pp.date_of_birth = dob
            or (pp.date_of_birth is null and x.user_id is null and x.is_junior = (dob > current_date - interval '18 years')))
     order by pp.date_of_birth nulls last, x.created_at, x.id limit 1;
    if p.id is null then
      insert into public.players (first_name, last_name, is_junior, is_active, awaiting_consent)
      values (fn, ln, dob > current_date - interval '18 years', true, dob > current_date - interval '18 years')
      returning * into p;
      added := added + 1;
    else
      matched := matched + 1;
    end if;
    update public.player_private pp set date_of_birth = dob where pp.player_id = p.id and pp.date_of_birth is null;

    if coalesce(r.v ->> 'team_id', '') <> '' then
      perform private.assert_writable('team_management');
      select t.* into tm from public.teams t where t.id::text = r.v ->> 'team_id' and t.is_active;
      if tm.id is null or not exists (select 1 from public.seasons s where s.id = import_learners_impl.season_id) then
        perform private.raise_error('NOT_FOUND', 'Row ' || r.i || ': that team or season no longer exists.');
      end if;
      if tm.category = 'junior' and not p.is_junior then
        perform private.raise_error('INVALID_INPUT', 'Row ' || r.i || ': an adult cannot join a junior team.');
      end if;
      insert into public.team_players (team_id, season_id, player_id) values (tm.id, import_learners_impl.season_id, p.id)
      on conflict do nothing;
      get diagnostics n_rows = row_count;
      if n_rows > 0 then
        squads := squads + 1;
        new_squads := jsonb_set(new_squads, array[tm.id::text], coalesce(new_squads -> tm.id::text, '[]') || to_jsonb(p.id));
      end if;
    end if;

    if em is not null and p.is_junior
       and not exists (select 1 from public.player_guardians g where g.player_id = p.id) then
      insert into public.guardian_invites as gi (player_id, invitee_email, invited_by) values (p.id, em, (select auth.uid()))
      on conflict (player_id) do update
        set invitee_email = excluded.invitee_email, invited_by = excluded.invited_by, invited_at = now(), emailed_at = null, declined_at = null
        where gi.invitee_email <> excluded.invitee_email;
      get diagnostics n_rows = row_count;
      if n_rows > 0 then
        invited := invited + 1;
        addrs := array_append(addrs, em);
      end if;
    end if;
  end loop;

  for r in select t.key::uuid as tid, array(select jsonb_array_elements_text(t.value)::uuid) as pids from jsonb_each(new_squads) t loop
    perform private.notify_squad_additions(r.tid, import_learners_impl.season_id, r.pids);
  end loop;
  for a in select distinct x from unnest(addrs) x order by x loop
    if private.email_guardian(a) then
      emailed := emailed + 1;
    end if;
  end loop;
  return jsonb_build_object('added', added, 'matched', matched, 'squads', squads, 'invited', invited, 'emailed', emailed);
end;
$$;
create function public.import_learners(season_id uuid, learners jsonb)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.import_learners_impl(season_id, learners); $$;

-- ══ Who has not answered (admin) ══════════════════════════════════════════════════════════════════
create function private.list_guardian_invites_impl()
returns table (player_id uuid, first_name text, last_name text, teams text[], email text, status text,
               emailed_at timestamptz, waiting boolean)
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.begin_rpc('list_guardian_invites');
  if not private.has_capability('admin') then
    perform private.raise_error('FORBIDDEN', 'Only an admin can see this.');
  end if;
  return query
    select p.id, p.first_name, p.last_name,
           array(select distinct t.name from public.team_players tp join public.teams t on t.id = tp.team_id where tp.player_id = p.id order by t.name),
           i.invitee_email,
           case when i.player_id is null then 'no_email' when i.declined_at is not null then 'declined' else 'invited' end,
           i.emailed_at, p.awaiting_consent
      from public.players p
      left join public.guardian_invites i on i.player_id = p.id
     where p.archived_at is null and p.is_junior and (p.awaiting_consent or i.player_id is not null)
     order by p.first_name, p.last_name, p.id;
end;
$$;
create function public.list_guardian_invites()
returns table (player_id uuid, first_name text, last_name text, teams text[], email text, status text,
               emailed_at timestamptz, waiting boolean)
language sql security invoker set search_path = ''
as $$ select * from private.list_guardian_invites_impl(); $$;

-- Invites, corrects the address, or sends again. True when an email went out.
create function private.invite_guardian_impl(player_id uuid, email text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  em text := private.valid_invite_email(email);
begin
  perform private.begin_rpc('invite_guardian');
  perform private.assert_learner_admin();
  if em is null then
    perform private.raise_error('INVALID_INPUT', 'Enter a valid email address.');
  end if;
  if not exists (select 1 from public.players p where p.id = invite_guardian_impl.player_id and p.is_junior and p.archived_at is null)
     or exists (select 1 from public.player_guardians g where g.player_id = invite_guardian_impl.player_id) then
    perform private.raise_error('INVALID_INPUT', 'Only a junior without a guardian can be confirmed this way.');
  end if;
  perform private.check_rate_limit('invite_guardian', 200, interval '1 hour');
  insert into public.guardian_invites (player_id, invitee_email, invited_by) values (invite_guardian_impl.player_id, em, (select auth.uid()))
  on conflict on constraint guardian_invites_pkey do update
    set invitee_email = excluded.invitee_email, invited_by = excluded.invited_by, invited_at = now(), emailed_at = null, declined_at = null;
  return private.email_guardian(em);
end;
$$;
create function public.invite_guardian(player_id uuid, email text)
returns boolean language sql security invoker set search_path = ''
as $$ select private.invite_guardian_impl(player_id, email); $$;

-- Emails everyone outstanding who was not emailed in the last 24 hours; returns how many emails went out.
create function private.remind_guardians_impl()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  a text;
  n int := 0;
begin
  perform private.begin_rpc('remind_guardians');
  perform private.assert_learner_admin();
  for a in select i.invitee_email from public.guardian_invites i
            where i.declined_at is null group by i.invitee_email
           having coalesce(max(i.emailed_at), '-infinity') < now() - interval '24 hours' loop
    if private.email_guardian(a) then
      n := n + 1;
    end if;
  end loop;
  return n;
end;
$$;
create function public.remind_guardians()
returns int language sql security invoker set search_path = ''
as $$ select private.remind_guardians_impl(); $$;

-- ══ The guardian ══════════════════════════════════════════════════════════════════════════════════
-- Only an account whose address is confirmed: anyone can sign up with someone else's.
create function private.my_confirmed_email()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select lower(u.email) from auth.users u where u.id = (select auth.uid()) and u.email_confirmed_at is not null;
$$;

create function private.my_guardian_invites_impl()
returns table (player_id uuid, first_name text, last_initial text, waiting boolean)
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.begin_rpc('my_guardian_invites');
  return query
    select p.id, p.first_name, left(p.last_name, 1), p.awaiting_consent
      from public.guardian_invites i join public.players p on p.id = i.player_id
     where i.invitee_email = private.my_confirmed_email() and i.declined_at is null
       and p.archived_at is null and p.is_junior
     order by p.first_name, p.id;
end;
$$;
create function public.my_guardian_invites()
returns table (player_id uuid, first_name text, last_initial text, waiting boolean)
language sql security invoker set search_path = ''
as $$ select * from private.my_guardian_invites_impl(); $$;

create function private.assert_my_invite(player_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    perform private.raise_error('NOT_AUTHENTICATED', 'Sign in required.');
  end if;
  perform private.assert_writable('juniors');
  perform 1 from public.guardian_invites i join public.players p on p.id = i.player_id
   where i.player_id = assert_my_invite.player_id and i.invitee_email = private.my_confirmed_email()
     and i.declined_at is null and p.archived_at is null and p.is_junior
     for update of i;
  if not found then
    perform private.raise_error('NOT_FOUND', 'This invitation is no longer open.');
  end if;
end;
$$;

-- Links the caller as guardian and records their consent and the privacy notice (which also ends the wait).
create function private.accept_guardian_invite_impl(player_id uuid, relationship text, version text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.begin_rpc('accept_guardian_invite');
  perform private.assert_my_invite(player_id);
  if relationship is null or relationship not in ('parent', 'guardian', 'other') or coalesce(btrim(version), '') = '' then
    perform private.raise_error('INVALID_INPUT', 'Say how you are related to the child.');
  end if;
  if exists (select 1 from public.players p where p.id = accept_guardian_invite_impl.player_id and p.user_id = (select auth.uid())) then
    perform private.raise_error('FORBIDDEN', 'You cannot be your own guardian.');
  end if;
  insert into public.player_guardians (guardian_user_id, player_id, relationship)
  values ((select auth.uid()), accept_guardian_invite_impl.player_id, accept_guardian_invite_impl.relationship)
  on conflict do nothing;
  insert into public.consents (subject_player_id, given_by_user_id, kind, version)
  select accept_guardian_invite_impl.player_id, (select auth.uid()), k, accept_guardian_invite_impl.version
    from unnest(array['guardian_consent', 'privacy_notice']) k;
end;
$$;
create function public.accept_guardian_invite(player_id uuid, relationship text, version text)
returns void language sql security invoker set search_path = ''
as $$ select private.accept_guardian_invite_impl(player_id, relationship, version); $$;

create function private.decline_guardian_invite_impl(player_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.begin_rpc('decline_guardian_invite');
  perform private.assert_my_invite(player_id);
  update public.guardian_invites i set declined_at = now() where i.player_id = decline_guardian_invite_impl.player_id;
end;
$$;
create function public.decline_guardian_invite(player_id uuid)
returns void language sql security invoker set search_path = ''
as $$ select private.decline_guardian_invite_impl(player_id); $$;

-- ══ Own data: an open invitation is personal data of the person invited (otherwise unchanged) ══════
CREATE OR REPLACE FUNCTION private.export_my_data_impl()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    'coached_teams', coalesce((select jsonb_agg(tm.name order by tm.name) from public.team_staff ts join public.teams tm on tm.id = ts.team_id
                                where ts.user_id = uid), '[]'),
    'notification_settings', (select to_jsonb(n) - 'user_id' from public.notification_settings n where n.user_id = uid),
    'players', coalesce((select jsonb_agg(to_jsonb(p) order by p.created_at) from public.players p where p.id = any (pids)), '[]'),
    'player_private', coalesce((select jsonb_agg(to_jsonb(pp)) from public.player_private pp where pp.player_id = any (pids)), '[]'),
    'guardians', coalesce((select jsonb_agg(jsonb_build_object('player_id', g.player_id, 'relationship', g.relationship,
                                                               'is_you', g.guardian_user_id = uid, 'created_at', g.created_at))
                             from public.player_guardians g where g.player_id = any (pids)), '[]'),
    'consents', coalesce((select jsonb_agg(to_jsonb(c) order by c.given_at) from public.consents c
                           where c.subject_player_id = any (pids) or c.given_by_user_id = uid), '[]'),
    'guardian_invitations', coalesce((select jsonb_agg(jsonb_build_object('player_id', i.player_id, 'invited_at', i.invited_at, 'declined_at', i.declined_at))
                                        from public.guardian_invites i where em is not null and i.invitee_email = lower(em)), '[]'),
    'availability', coalesce((select jsonb_agg(to_jsonb(a) order by a.submitted_at) from public.player_availability a
                               where a.player_id = any (pids)), '[]'),
    'squads', coalesce((select jsonb_agg(jsonb_build_object('player_id', tp.player_id, 'team', tm.name, 'season', s.name) order by s.start_date, tm.name)
                          from public.team_players tp join public.teams tm on tm.id = tp.team_id join public.seasons s on s.id = tp.season_id
                         where tp.player_id = any (pids)), '[]'),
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
$function$;

CREATE OR REPLACE FUNCTION private.prepare_my_erasure_impl()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    delete from public.team_players tp where tp.player_id = pid;
  end if;
  delete from public.guardian_invites i where i.invitee_email = lower(em);
  -- Safeguarding checks recorded about this account are personal data: removed with it.
  delete from public.safeguarding_checks c where c.subject_user_id = uid;
  update public.consents c set withdrawn_at = now() where c.given_by_user_id = uid and c.withdrawn_at is null;
  return jsonb_build_object('user_id', uid, 'player_id', pid, 'email', em);
end;
$function$;


-- Erasing a guardian also clears their address from the audit rows of invitations (otherwise unchanged from 20261205000400).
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
    "guardian_invites": ["player_id"],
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
        or (a.table_name = 'guardian_invites' and email_l is not null
            and (a.old_values ->> 'invitee_email' = email_l or a.new_values ->> 'invitee_email' = email_l))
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

-- ══ Rights ════════════════════════════════════════════════════════════════════════════════════════
revoke all on function private.assert_learner_admin(), private.email_guardian(text), private.valid_invite_email(text),
  private.my_confirmed_email(), private.assert_my_invite(uuid) from public, anon, authenticated, service_role;
do $$
declare
  f text;
begin
  foreach f in array array['import_learners_impl(uuid, jsonb)', 'list_guardian_invites_impl()', 'invite_guardian_impl(uuid, text)', 'remind_guardians_impl()',
                           'my_guardian_invites_impl()', 'accept_guardian_invite_impl(uuid, text, text)', 'decline_guardian_invite_impl(uuid)'] loop
    execute 'revoke all on function private.' || f || ' from public, anon';
    execute 'grant execute on function private.' || f || ' to authenticated, service_role';
    execute 'revoke all on function public.' || replace(f, '_impl', '') || ' from public, anon';
    execute 'grant execute on function public.' || replace(f, '_impl', '') || ' to authenticated, service_role';
  end loop;
end;
$$;
