-- Audit log (spec §7.6): append-only, trigger-based, attributable (who, roles, source, before/after).
--
-- Attribution contract:
--   actor_kind  user     auth.uid() present (PostgREST request with a user JWT)
--               anon     JWT role anon
--               operator service_role or a direct (JWT-less) connection that SET LOCAL app.actor_kind = 'operator'
--               system   everything else (cron, service role or scripts without context)
--   source      current_setting('app.source') — 'rpc:<name>' via private.begin_rpc, 'cron:<job>' in every
--               cron body, 'script:<name>' for operator scripts — else 'unknown'.
-- Meta-tests in 001_meta enforce: every public table audited, every RPC impl and cron job sets app.source.

create table audit.log (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  txid bigint not null default txid_current(),
  actor_user_id uuid,
  actor_roles text[] not null default '{}',
  actor_kind text not null check (actor_kind in ('user', 'operator', 'system', 'anon')),
  source text not null default 'unknown',
  request_id text,
  table_name text not null,
  record_id text not null,
  action text not null check (action in ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE')),
  old_values jsonb,
  new_values jsonb,
  changed_fields text[]
);
comment on table audit.log is
  'Append-only audit trail. table_name is unqualified for public tables, schema-qualified otherwise. '
  'record_id is the row id, or the primary-key columns joined with '':'' (e.g. user_roles = user_id:role); '
  '''*'' for TRUNCATE. UPDATE rows hold only the changed keys (updated_at ignored).';

create index audit_log_table_record_idx on audit.log (table_name, record_id);
create index audit_log_actor_idx on audit.log (actor_user_id, occurred_at);
create index audit_log_occurred_brin on audit.log using brin (occurred_at);

-- No policies: only the owner and BYPASSRLS roles (service_role, read-only grant below) see rows directly.
alter table audit.log enable row level security;

-- Tamper-proofing: nobody but the owner holds write privileges, and even the owner is stopped by
-- audit.prevent_mutation unless the transaction set app.audit_maintenance = 'on' (retention, erasure).
revoke all on table audit.log from public, anon, authenticated, service_role;
grant usage on schema audit to service_role;
grant select on table audit.log to service_role;

-- ---------------------------------------------------------------------------------------------- write path

-- Resolves the actor and appends one row. Invoker: only ever called from the SECURITY DEFINER triggers
-- below (running as the owner); no role is granted EXECUTE.
create function audit.write(table_name text, record_id text, action text, old_values jsonb, new_values jsonb,
                            changed_fields text[])
returns void
language plpgsql
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  jwt_role text := nullif((select auth.jwt()) ->> 'role', '');
  hdr text := nullif(current_setting('request.headers', true), '');
  kind text;
begin
  kind := case
    when uid is not null then 'user'
    when jwt_role = 'anon' then 'anon'
    when coalesce(jwt_role, 'service_role') = 'service_role'
         and current_setting('app.actor_kind', true) = 'operator' then 'operator'
    else 'system'
  end;
  insert into audit.log (actor_user_id, actor_roles, actor_kind, source, request_id, table_name, record_id,
                         action, old_values, new_values, changed_fields)
  values (
    uid,
    case when uid is null then '{}'::text[] else private.my_roles()::text[] end,
    kind,
    coalesce(nullif(current_setting('app.source', true), ''), 'unknown'),
    case when hdr is not null and pg_input_is_valid(hdr, 'jsonb') then left(hdr::jsonb ->> 'x-request-id', 128) end,
    write.table_name, write.record_id, write.action, write.old_values, write.new_values, write.changed_fields);
end;
$$;

-- Row-level capture. Trigger arguments name extra columns whose changes alone are not audit events
-- (updated_at is always ignored).
create function audit.capture()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  ignored text[] := array['updated_at'] || coalesce(tg_argv, '{}'::text[]);
  full_old jsonb;
  full_new jsonb;
  o jsonb;
  n jsonb;
  rec jsonb;
  changed text[];
  rid text;
begin
  if tg_op in ('UPDATE', 'DELETE') then
    full_old := to_jsonb(old);
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    full_new := to_jsonb(new);
  end if;
  rec := coalesce(full_new, full_old);

  if tg_op = 'UPDATE' then
    select array_agg(k order by k) into changed
      from jsonb_object_keys(full_new) k
     where full_new -> k is distinct from full_old -> k
       and k <> all (ignored);
    if changed is null then
      return null; -- no-op update: not an audit event
    end if;
    select jsonb_object_agg(k, full_old -> k), jsonb_object_agg(k, full_new -> k)
      into o, n
      from unnest(changed) k;
  else
    o := full_old;
    n := full_new;
  end if;

  rid := rec ->> 'id';
  if rid is null then
    select string_agg(rec ->> a.attname, ':' order by k.ord) into rid
      from pg_catalog.pg_index i
     cross join lateral unnest(i.indkey::int2[]) with ordinality k(attnum, ord)
      join pg_catalog.pg_attribute a on a.attrelid = i.indrelid and a.attnum = k.attnum
     where i.indrelid = tg_relid and i.indisprimary;
  end if;

  perform audit.write(
    case when tg_table_schema = 'public' then tg_table_name else tg_table_schema || '.' || tg_table_name end,
    coalesce(rid, '?'), tg_op, o, n, changed);
  return null;
end;
$$;

create function audit.capture_truncate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform audit.write(
    case when tg_table_schema = 'public' then tg_table_name else tg_table_schema || '.' || tg_table_name end,
    '*', 'TRUNCATE', null, null, null);
  return null;
end;
$$;

create function audit.prevent_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_setting('app.audit_maintenance', true) is distinct from 'on' then
    perform private.raise_error('AUDIT_IMMUTABLE', 'The audit log is append-only.');
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

create trigger audit_log_immutable
  before update or delete on audit.log
  for each row execute function audit.prevent_mutation();
create trigger audit_log_no_truncate
  before truncate on audit.log
  for each statement execute function audit.prevent_mutation();

-- Attaches both capture triggers (idempotent). Invoker, owner-only: the caller must own the table.
create function private.attach_audit(rel regclass, ignored_columns text[] default '{}')
returns void
language plpgsql
set search_path = ''
as $$
declare
  args text := coalesce((select string_agg(quote_literal(c), ', ') from unnest(ignored_columns) c), '');
begin
  if not exists (select 1 from pg_catalog.pg_trigger t where t.tgrelid = rel and t.tgname = 'audit_capture') then
    execute format('create trigger audit_capture after insert or update or delete on %s '
                   'for each row execute function audit.capture(%s)', rel, args);
  end if;
  if not exists (select 1 from pg_catalog.pg_trigger t where t.tgrelid = rel and t.tgname = 'audit_capture_truncate') then
    execute format('create trigger audit_capture_truncate after truncate on %s '
                   'for each statement execute function audit.capture_truncate()', rel);
  end if;
end;
$$;

do $$
declare
  r record;
begin
  for r in select c.oid::regclass as rel from pg_catalog.pg_class c
            where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') loop
    perform private.attach_audit(r.rel);
  end loop;
end;
$$;
-- Lock heartbeats (every 30s) are not audit events; acquisition, handover and release are.
select private.attach_audit('private.scoring_sessions', array['heartbeat_at']);
select private.attach_audit('private.undone_balls');
-- private.rate_limits is deliberately not audited (counter noise).

-- New public tables are audited automatically.
create function audit.require_trigger()
returns event_trigger
language plpgsql
set search_path = ''
as $$
declare
  r record;
begin
  for r in select * from pg_catalog.pg_event_trigger_ddl_commands() c
            where c.object_type = 'table' and c.schema_name = 'public' loop
    perform private.attach_audit(r.objid::regclass);
  end loop;
end;
$$;

create event trigger audit_require_trigger on ddl_command_end
  when tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
  execute function audit.require_trigger();

-- ---------------------------------------------------------------------------------------------- read path

-- Admin-only rows; everyone else sees none.
create function private.audit_events_rows()
returns table (id bigint, occurred_at timestamptz, txid bigint, actor_user_id uuid, actor_roles text[],
               actor_kind text, source text, request_id text, table_name text, record_id text, action text,
               old_values jsonb, new_values jsonb, changed_fields text[])
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (select private.has_capability('admin')) then
    return;
  end if;
  return query
    select l.id, l.occurred_at, l.txid, l.actor_user_id, l.actor_roles, l.actor_kind, l.source, l.request_id,
           l.table_name, l.record_id, l.action, l.old_values, l.new_values, l.changed_fields
      from audit.log l;
end;
$$;

create view public.audit_events with (security_invoker = true) as
  select * from private.audit_events_rows();
comment on view public.audit_events is 'Audit trail (admin only; other callers get no rows). Filter by table_name, record_id, actor_user_id, occurred_at.';

revoke all on public.audit_events from public, anon, authenticated;
grant select on public.audit_events to authenticated;
grant execute on function private.audit_events_rows() to authenticated;

-- ---------------------------------------------------------------------------------------------- retention

-- club_settings.audit_retention_years: {"commerce": 7, "default": 2}. A CHECK enforces the floors (commerce >= 7,
-- default >= 1); the job is still defensive: a missing, non-numeric or out-of-range value falls back to the floor
-- (commerce 7) / the default (2) instead of failing or purging early, and values are clamped to [floor, 100].
create function private.audit_retention()
returns bigint
language plpgsql
set search_path = ''
as $$
declare
  yrs jsonb;
  commerce_years int;
  default_years int;
  n bigint;
begin
  select s.audit_retention_years into yrs from public.club_settings s limit 1;
  commerce_years := case when jsonb_typeof(yrs -> 'commerce') = 'number'
                         then least(100, greatest(7, floor((yrs ->> 'commerce')::numeric)))::int else 7 end;
  default_years := case when jsonb_typeof(yrs -> 'default') = 'number'
                        then least(100, greatest(1, floor((yrs ->> 'default')::numeric)))::int else 2 end;
  perform set_config('app.audit_maintenance', 'on', true);
  delete from audit.log l
   where l.occurred_at < now() - make_interval(years => case
           when l.table_name in ('orders', 'order_items', 'memberships', 'products') then commerce_years
           else default_years end);
  get diagnostics n = row_count;
  perform set_config('app.audit_maintenance', 'off', true);
  return n;
end;
$$;

select cron.schedule('audit-retention', '0 3 1 * *',
  $$select set_config('app.source', 'cron:audit_retention', true); select private.audit_retention();$$);

-- ---------------------------------------------------------------------------------------------- POPIA erasure

-- PII keys nulled in rows whose data subject is being erased.
create function audit.redact_pii(v jsonb, table_name text)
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
                then 'null'::jsonb
              else e.value end)
       from jsonb_each(v) e),
    '{}'::jsonb) end;
$$;

-- Erasure (P4). One random pseudonym per call; the mapping is not stored anywhere.
--  1. Every occurrence of the subject's user_id / player_id (actor_user_id, record_id components, and any
--     value anywhere in old_values/new_values) is replaced with the pseudonym.
--  2. PII keys are nulled only in records whose DATA SUBJECT is this person, found through the per-table
--     subject-key map below (or, for enquiries, lower(email) = subject_email). Actor columns
--     (created_by, reviewed_by, handled_by, invited_by, granted_by, holder_user_id, handover_to, ...) are
--     pseudonymised but never make a record "about" the subject, so other people's data is kept.
--     order_items is not mapped: it holds no PII (product, size, qty, price) and is only reachable via its order.
-- Returns the number of audit rows changed.
create function audit.pseudonymise_subject(user_id uuid, player_id uuid, subject_email text default null)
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

grant execute on function audit.pseudonymise_subject(uuid, uuid, text) to service_role;
