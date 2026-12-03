-- P4-2 POPIA baseline: a member downloads everything the club holds about them and their dependants (right of
-- access), and deletes their own account (erasure). Consents (privacy notice, guardian, photo, marketing) already
-- exist as append-only evidence (give_consent / withdraw_consent); the app now records them.
--
-- Erasure keeps what the club must or may keep: match records and stats (the player's name stays on scorecards;
-- legitimate interest in historical sporting records) and orders (financial records, 7 years). Everything else
-- personal goes: private details are cleared, the profile is archived and unlinked, consents given are withdrawn,
-- the auth account is deleted (notifications, preferences, roles, guardian links and claims cascade), and audit rows
-- are pseudonymised (audit.pseudonymise_subject).

-- ══ Fix: consents block account deletion ═══════════════════════════════════════════════════════════
-- consents.given_by_user_id is ON DELETE SET NULL, but the immutability trigger refused that update, so no account
-- that had ever given a consent could be deleted. The one extra change allowed: the giver's account going away.
create or replace function private.consents_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.id, new.subject_player_id, new.kind, new.version, new.given_at)
       is distinct from (old.id, old.subject_player_id, old.kind, old.version, old.given_at)
     or (new.given_by_user_id is distinct from old.given_by_user_id and new.given_by_user_id is not null)
     or (old.withdrawn_at is not null and new.withdrawn_at is distinct from old.withdrawn_at) then
    raise exception using errcode = 'P0001', message = 'INVALID_INPUT', detail = 'Consents can only be withdrawn.';
  end if;
  return new;
end;
$$;

-- ══ Right of access: export ════════════════════════════════════════════════════════════════════════
-- Allowed while the club is suspended (a statutory right, like consent withdrawal).
create function private.export_my_data_impl()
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
                                where n.user_id = uid), '[]')
  );
end;
$$;
create function public.export_my_data()
returns jsonb language sql security invoker set search_path = ''
as $$ select private.export_my_data_impl(); $$;

-- ══ Erasure, step 1 (as the member) ════════════════════════════════════════════════════════════════
-- Clears and archives the member's own profile and withdraws the consents they gave. The app then deletes the auth
-- account with the service role and pseudonymises the audit log (erase_audit_subject). Returns what step 2 needs.
-- Allowed while the club is suspended. The last admin cannot leave (LAST_ADMIN).
create function private.prepare_my_erasure_impl()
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
  end if;
  update public.consents c set withdrawn_at = now() where c.given_by_user_id = uid and c.withdrawn_at is null;
  return jsonb_build_object('user_id', uid, 'player_id', pid, 'email', em);
end;
$$;
create function public.prepare_my_erasure()
returns jsonb language sql security invoker set search_path = ''
as $$ select private.prepare_my_erasure_impl(); $$;

-- ══ Erasure, step 3 (service role) ═════════════════════════════════════════════════════════════════
-- PostgREST only exposes public: this is the service role's door to audit.pseudonymise_subject (which re-checks
-- that the caller is the service role).
create function private.erase_audit_subject_impl(user_id uuid, player_id uuid, subject_email text)
returns int
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.begin_rpc('erase_audit_subject');
  return audit.pseudonymise_subject(user_id, player_id, subject_email);
end;
$$;
create function public.erase_audit_subject(user_id uuid, player_id uuid, subject_email text)
returns int language sql security invoker set search_path = ''
as $$ select private.erase_audit_subject_impl(user_id, player_id, subject_email); $$;

-- Same body as 20261201000900_audit.sql, with notification_settings (P4-1) added to the subject-key map.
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
    "match_players": ["player_id"]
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

grant execute on function private.export_my_data_impl(), public.export_my_data(),
  private.prepare_my_erasure_impl(), public.prepare_my_erasure() to authenticated;
revoke all on function public.erase_audit_subject(uuid, uuid, text) from public, anon, authenticated;
revoke all on function private.erase_audit_subject_impl(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.erase_audit_subject(uuid, uuid, text),
  private.erase_audit_subject_impl(uuid, uuid, text) to service_role;
