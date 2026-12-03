-- P4-1 transactional email (database-foundation spec §7.7): a transactional outbox drained by pg_cron + pg_net.
--
--  * Producers write private.outbox rows in the same transaction as the change: every in-app notification
--    (unless the user turned emails off), order confirmations with EFT details, and guest order status changes.
--  * private.dispatch_outbox() runs every minute: it reconciles the responses of earlier requests
--    (net._http_response), then sends due rows. Resend: one /emails/batch request of up to 100 rows per tick
--    (Resend's default rate limit is 2 requests/second), plus one "solo" row (a row whose batch failed is
--    retried on its own, so one bad address cannot sink a whole batch). Mailpit (local dev): one request per row.
--  * Exponential backoff (1, 2, 4 … 128 minutes); dead-lettered after 8 attempts; admins see failures and
--    retry them (list_email_failures / retry_email). Sent rows are kept 30 days, dead rows 90 days.
--  * Off until the operator runs private.configure_email (postgres only); the API key lives in Vault.

create extension if not exists pg_net with schema extensions;

-- ══ Configuration (operator) ═══════════════════════════════════════════════════════════════════════
create table private.email_config (
  id boolean primary key default true check (id),
  enabled boolean not null default false,
  provider text not null default 'resend' check (provider in ('resend', 'mailpit')),
  api_url text not null default 'https://api.resend.com',
  from_address text not null default '' check (length(from_address) <= 320),
  site_url text not null default '' check (site_url = '' or site_url ~ '^https?://[^\s/]+[^\s]*[^/\s]$'),
  updated_at timestamptz not null default now()
);
alter table private.email_config enable row level security;
insert into private.email_config default values;

-- from_address: 'Club Name <noreply@club.example>' or a bare address (the sending domain must be verified with
-- the provider). site_url: the club's public URL, used for links in emails. api_url: provider base URL.
create function private.configure_email(provider text, from_address text, api_key text, site_url text,
                                        api_url text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  sid uuid;
  addr text := btrim(coalesce(from_address, ''));
begin
  if provider not in ('resend', 'mailpit') then
    perform private.raise_error('INVALID_INPUT', 'provider must be resend or mailpit.');
  end if;
  if private.email_address_of(addr) is null then
    perform private.raise_error('INVALID_INPUT', 'from_address must be "Name <address>" or an address.');
  end if;
  if coalesce(api_key, '') = '' then
    perform private.raise_error('INVALID_INPUT', 'api_key is required.');
  end if;
  if coalesce(site_url, '') !~ '^https?://[^\s/]+[^\s]*[^/\s]$' then
    perform private.raise_error('INVALID_INPUT', 'site_url must be an http(s) URL without a trailing slash.');
  end if;
  select s.id into sid from vault.secrets s where s.name = 'email_api_key';
  if sid is null then
    perform vault.create_secret(api_key, 'email_api_key', 'Transactional email provider API key');
  else
    perform vault.update_secret(sid, api_key);
  end if;
  update private.email_config c
     set enabled = true, provider = configure_email.provider, from_address = addr,
         site_url = configure_email.site_url,
         api_url = coalesce(nullif(btrim(configure_email.api_url), ''),
                            case configure_email.provider when 'resend' then 'https://api.resend.com'
                                                          else 'http://localhost:8025' end),
         updated_at = now();
end;
$$;

create function private.disable_email()
returns void
language sql
security definer
set search_path = ''
as $$
  update private.email_config set enabled = false, updated_at = now();
$$;

-- 'Name <a@b.c>' or 'a@b.c' → the address; NULL when it is not one.
create function private.email_address_of(v text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when m is not null and m[2] ~ '^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$' then m[2]
    when btrim(coalesce(v, '')) ~ '^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$' then btrim(v)
  end
  from (select regexp_match(coalesce(v, ''), '^\s*(.*?)\s*<([^<>]+)>\s*$') as m) x;
$$;

-- The display name of 'Name <a@b.c>' (NULL for a bare address).
create function private.email_name_of(v text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(btrim((regexp_match(coalesce(v, ''), '^\s*(.*?)\s*<[^<>]+>\s*$'))[1], ' "'), '');
$$;

-- Enabled config, or NULL when email is off (not configured, disabled, or no key in Vault).
create function private.email_config_active()
returns private.email_config
language sql
stable
security definer
set search_path = ''
as $$
  select c from private.email_config c
   where c.enabled and c.from_address <> '' and c.site_url <> ''
     and exists (select 1 from vault.secrets s where s.name = 'email_api_key');
$$;

-- ══ Outbox ═════════════════════════════════════════════════════════════════════════════════════════
create table private.outbox (
  id uuid primary key default gen_random_uuid(),
  topic text not null default 'email' check (topic = 'email'),
  kind text not null check (btrim(kind) <> '' and length(kind) <= 60),
  -- {to, subject, text}; secrets in it (guest order links) are scrubbed once the row is sent or dead.
  payload jsonb not null,
  dedupe_key text unique,
  attempts int not null default 0,
  next_attempt_at timestamptz not null default now(),
  solo boolean not null default false,
  request_id bigint,
  claimed_at timestamptz,
  sent_at timestamptz,
  dead_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  constraint outbox_payload_shape check (
    jsonb_typeof(payload -> 'to') = 'string' and jsonb_typeof(payload -> 'subject') = 'string'
    and jsonb_typeof(payload -> 'text') = 'string')
);
create index outbox_due_idx on private.outbox (next_attempt_at)
  where sent_at is null and dead_at is null and request_id is null;
create index outbox_in_flight_idx on private.outbox (request_id) where request_id is not null;
create index outbox_created_idx on private.outbox (created_at);
alter table private.outbox enable row level security;

-- Queues one email; a no-op (NULL) when email is off or the address is invalid. dedupe_key makes it idempotent.
create function private.enqueue_email(to_email text, subject text, text_body text, kind text,
                                      dedupe_key text default null, secrets jsonb default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  addr text := lower(btrim(coalesce(to_email, '')));
  oid uuid;
begin
  if private.email_config_active() is null then
    return null;
  end if;
  if length(addr) > 254 or addr !~ '^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$' then
    return null;
  end if;
  insert into private.outbox (kind, payload, dedupe_key)
  values (enqueue_email.kind,
          jsonb_build_object('to', addr, 'subject', left(regexp_replace(coalesce(subject, ''), '\s+', ' ', 'g'), 200),
                             'text', left(coalesce(text_body, ''), 20000))
            || case when secrets is not null then jsonb_build_object('secret_keys', secrets) else '{}'::jsonb end,
          enqueue_email.dedupe_key)
  on conflict on constraint outbox_dedupe_key_key do nothing
  returning id into oid;
  return oid;
end;
$$;

-- Standard footer: club name and why the email was sent.
create function private.email_footer(why text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select E'\n\n-- \n' || coalesce((select s.name from public.club_settings s limit 1), '')
         || coalesce(E'\n' || nullif(why, ''), '');
$$;

-- ══ Per-user email preference ══════════════════════════════════════════════════════════════════════
create table public.notification_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email_notifications boolean not null default true,
  updated_at timestamptz not null default now()
);
create trigger notification_settings_updated_at before update on public.notification_settings
  for each row execute function private.set_updated_at();
alter table public.notification_settings enable row level security;
grant select on public.notification_settings to authenticated;
grant select, insert, update, delete on public.notification_settings to service_role;
create policy notification_settings_select_own on public.notification_settings for select to authenticated
  using (user_id = (select auth.uid()));

-- Allowed while the club is suspended (a preference, like marking notifications read).
create function private.set_email_notifications_impl(enabled boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  perform private.begin_rpc('set_email_notifications');
  if uid is null then
    perform private.raise_error('NOT_AUTHENTICATED', 'Sign in required.');
  end if;
  if enabled is null then
    perform private.raise_error('INVALID_INPUT', 'enabled is required.');
  end if;
  insert into public.notification_settings (user_id, email_notifications) values (uid, enabled)
  on conflict (user_id) do update set email_notifications = excluded.email_notifications
   where public.notification_settings.email_notifications is distinct from excluded.email_notifications;
end;
$$;
create function public.set_email_notifications(enabled boolean)
returns void language sql security invoker set search_path = ''
as $$ select private.set_email_notifications_impl(enabled); $$;

-- ══ Producer: in-app notifications ═════════════════════════════════════════════════════════════════
-- The page a notification links to; mirrors notificationLink() in lib/notifications.ts (change both together).
create function private.notification_path(type text, data jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select coalesce(case
    when type like 'availability%' then '/availability/' || nullif(data ->> 'window_id', '')
    when type like 'selection%' then '/selection/' || nullif(data ->> 'match_id', '')
    when type = 'match_completed' then '/matches/' || nullif(data ->> 'match_id', '')
    when type like 'order\_%' then '/shop/order/' || nullif(data ->> 'order_id', '')
    when type like 'membership%' then '/shop' || coalesce('?for=' || nullif(data ->> 'player_id', ''), '')
    when type = 'claim_reviewed' then '/dashboard'
  end, '/notifications');
$$;

create function private.email_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  cfg private.email_config := private.email_config_active();
  addr text;
begin
  if cfg is null then
    return null;
  end if;
  if exists (select 1 from public.notification_settings x
              where x.user_id = new.user_id and not x.email_notifications) then
    return null;
  end if;
  select u.email into addr from auth.users u where u.id = new.user_id and u.deleted_at is null;
  perform private.enqueue_email(addr, new.title,
    coalesce(nullif(new.body, '') || E'\n\n', '')
      || cfg.site_url || private.notification_path(new.type, new.data)
      || private.email_footer('You get these emails because you have an account at ' || cfg.site_url
                              || E'. Turn them off on ' || cfg.site_url || '/notifications'),
    'notification:' || new.type, 'notification:' || new.id);
  return null;
end;
$$;
create trigger notifications_email after insert on public.notifications
  for each row execute function private.email_notification();

-- ══ Producer: orders ═══════════════════════════════════════════════════════════════════════════════
create function private.format_money(cents bigint, currency text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when currency = 'ZAR' then 'R' else coalesce(currency, '') || ' ' end
         || to_char(cents / 100.0, 'FM999G999G990D00');
$$;

-- Order confirmation with the EFT details. Guests get their order link (the access token is only in the
-- outbox until the email is sent); members get the order page.
create function private.email_order_confirmation(order_id uuid, guest_token text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  cfg private.email_config := private.email_config_active();
  o public.orders;
  s public.club_settings;
  lines text;
  link text;
  is_membership boolean;
begin
  if cfg is null then
    return;
  end if;
  select * into o from public.orders x where x.id = email_order_confirmation.order_id;
  select * into s from public.club_settings limit 1;
  select string_agg(oi.qty || ' × ' || p.name || coalesce(' (' || oi.size || ')', '') || '  '
                    || private.format_money(oi.qty::bigint * oi.unit_price_cents, s.currency), E'\n' order by p.name),
         bool_or(p.category = 'membership')
    into lines, is_membership
    from public.order_items oi join public.products p on p.id = oi.product_id
   where oi.order_id = o.id;
  link := case
    when guest_token is not null then cfg.site_url || '/order?token=' || guest_token
    when is_membership then cfg.site_url || '/membership/order/' || o.id
    else cfg.site_url || '/shop/order/' || o.id end;
  perform private.enqueue_email(o.customer_email, 'Order ' || o.reference || ' received',
    'Hi ' || o.customer_name || E',\n\nThank you for your order ' || o.reference || E'.\n\n'
      || coalesce(lines, '') || E'\n\nTotal: ' || private.format_money(o.amount_total_cents, s.currency)
      || E'\n\nPlease pay by EFT using ' || o.reference || E' as the reference.\n'
      || coalesce('Bank: ' || s.bank_name || E'\n', '')
      || coalesce('Account name: ' || s.bank_account_name || E'\n', '')
      || coalesce('Account number: ' || s.bank_account_number || E'\n', '')
      || coalesce('Branch code: ' || s.bank_branch_code || E'\n', '')
      || E'\nYour order: ' || link
      || case when guest_token is not null then E'\n(Keep this link private: it opens your order.)' else '' end
      || private.email_footer('You get this email because you placed an order at ' || cfg.site_url || '.'),
    'order_confirmation', 'order_confirmation:' || o.id,
    case when guest_token is not null then jsonb_build_array(guest_token) end);
end;
$$;

create function private.create_order_with_confirmation(items jsonb, customer jsonb, player_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  res jsonb := private.create_order_impl(items, customer, player_id);
begin
  perform private.email_order_confirmation((res ->> 'order_id')::uuid, res ->> 'guest_access_token');
  return res;
end;
$$;

create or replace function public.create_order(items jsonb, customer jsonb, player_id uuid default null)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.create_order_with_confirmation(items, customer, player_id); $$;

-- Same signature as before; guests (no account, so no in-app notification) now get the status change by email.
create or replace function private.notify_order(o public.orders, kind text, title text, body text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if o.user_id is not null then
    perform private.notify(o.user_id, 'order_' || kind, title, body,
      jsonb_build_object('order_id', o.id, 'reference', o.reference),
      'order_' || kind || ':' || o.id || ':' || o.user_id);
  else
    perform private.enqueue_email(o.customer_email, title,
      body || E'\n\nOpen your order with the link in your order confirmation email.'
        || private.email_footer('You get this email because you placed an order with us.'),
      'order_' || kind, 'order_' || kind || ':' || o.id);
  end if;
end;
$$;

-- ══ Dispatcher ═════════════════════════════════════════════════════════════════════════════════════
-- Removes guest tokens and other secrets from a payload's text once they are no longer needed.
create function private.scrub_payload(p jsonb)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  t text := p ->> 'text';
  k text;
begin
  if jsonb_typeof(p -> 'secret_keys') <> 'array' then
    return p;
  end if;
  for k in select jsonb_array_elements_text(p -> 'secret_keys') loop
    t := replace(t, k, '[removed]');
  end loop;
  return (p - 'secret_keys') || jsonb_build_object('text', t);
end;
$$;

create function private.outbox_fail(ids uuid[], err text)
returns void
language sql
security definer
set search_path = ''
as $$
  update private.outbox o
     set attempts = o.attempts + 1,
         request_id = null, claimed_at = null,
         solo = true,
         last_error = left(err, 1000),
         next_attempt_at = now() + make_interval(mins => least(power(2, o.attempts)::int, 128)),
         dead_at = case when o.attempts + 1 >= 8 then now() end,
         payload = case when o.attempts + 1 >= 8 then private.scrub_payload(o.payload) else o.payload end
   where o.id = any (ids);
$$;

-- One HTTP request for rows (all Resend → one batch; Mailpit → callers pass one row).
create function private.outbox_send(cfg private.email_config, rows private.outbox[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  key text;
  reply text;
  body jsonb;
  hdrs jsonb;
  url text;
  rid bigint;
  r private.outbox;
begin
  select s.decrypted_secret into key from vault.decrypted_secrets s where s.name = 'email_api_key';
  select nullif(btrim(s.contact_email), '') into reply from public.club_settings s limit 1;
  if cfg.provider = 'resend' then
    url := cfg.api_url || '/emails/batch';
    select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
             'from', cfg.from_address, 'to', jsonb_build_array(x.payload ->> 'to'),
             'subject', x.payload ->> 'subject', 'text', x.payload ->> 'text',
             'reply_to', case when reply is not null then jsonb_build_array(reply) end)))
      into body from unnest(rows) x;
    hdrs := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || key,
                               'Idempotency-Key', (rows[1]).id::text || ':' || (rows[1]).attempts);
  else
    r := rows[1];
    url := cfg.api_url || '/api/v1/send';
    body := jsonb_strip_nulls(jsonb_build_object(
      'From', jsonb_strip_nulls(jsonb_build_object('Email', private.email_address_of(cfg.from_address),
                                                   'Name', private.email_name_of(cfg.from_address))),
      'To', jsonb_build_array(jsonb_build_object('Email', r.payload ->> 'to')),
      'Subject', r.payload ->> 'subject', 'Text', r.payload ->> 'text',
      'ReplyTo', case when reply is not null then jsonb_build_array(jsonb_build_object('Email', reply)) end));
    hdrs := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || key);
  end if;
  rid := net.http_post(url => url, body => body, headers => hdrs, timeout_milliseconds => 15000);
  update private.outbox o set request_id = rid, claimed_at = now()
   where o.id in (select x.id from unnest(rows) x);
end;
$$;

-- Returns the number of rows handed to pg_net this tick.
create function private.dispatch_outbox()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  cfg private.email_config := private.email_config_active();
  f record;
  batch private.outbox[];
  one private.outbox;
  sent int := 0;
begin
  -- 1. Reconcile requests whose response has arrived (or that never got one).
  for f in
    select o.request_id, array_agg(o.id) as ids, max(resp.status_code) as status_code,
           max(resp.error_msg) as error_msg, max(left(resp.content, 500)) as content,
           bool_or(resp.id is not null) as answered
      from private.outbox o
      left join net._http_response resp on resp.id = o.request_id
     where o.request_id is not null
     group by o.request_id
  loop
    if f.answered and f.status_code between 200 and 299 then
      update private.outbox o set sent_at = now(), request_id = null, last_error = null,
             payload = private.scrub_payload(o.payload)
       where o.id = any (f.ids);
    elsif f.answered then
      perform private.outbox_fail(f.ids, coalesce('HTTP ' || f.status_code || ': ' || f.content, f.error_msg,
                                                  'request failed'));
    elsif exists (select 1 from private.outbox o where o.id = any (f.ids)
                     and o.claimed_at < now() - interval '15 minutes') then
      perform private.outbox_fail(f.ids, 'no response from the email provider');
    end if;
  end loop;

  -- 2. Send due rows.
  if cfg is not null then
    if cfg.provider = 'resend' then
      batch := array(
        select o from private.outbox o
         where o.sent_at is null and o.dead_at is null and o.request_id is null
           and o.next_attempt_at <= now() and not o.solo
         order by o.next_attempt_at
         limit 100
           for update skip locked);
      if cardinality(batch) > 0 then
        perform private.outbox_send(cfg, batch);
        sent := sent + cardinality(batch);
      end if;
      for one in
        select o.* from private.outbox o
         where o.sent_at is null and o.dead_at is null and o.request_id is null
           and o.next_attempt_at <= now() and o.solo
         order by o.next_attempt_at
         limit 1
           for update skip locked
      loop
        perform private.outbox_send(cfg, array[one]);
        sent := sent + 1;
      end loop;
    else
      for one in
        select o.* from private.outbox o
         where o.sent_at is null and o.dead_at is null and o.request_id is null
           and o.next_attempt_at <= now()
         order by o.next_attempt_at
         limit 100
           for update skip locked
      loop
        perform private.outbox_send(cfg, array[one]);
        sent := sent + 1;
      end loop;
    end if;
  end if;

  -- 3. Retention.
  delete from private.outbox o
   where (o.sent_at is not null and o.sent_at < now() - interval '30 days')
      or (o.dead_at is not null and o.dead_at < now() - interval '90 days');
  return sent;
end;
$$;

select cron.schedule('email-dispatch', '* * * * *',
  $$select set_config('app.source', 'cron:email_dispatch', true); select private.dispatch_outbox();$$);

-- ══ Admin: delivery status, failures, retry ════════════════════════════════════════════════════════
create function private.require_admin()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    perform private.raise_error('NOT_AUTHENTICATED', 'Sign in required.');
  end if;
  if not (select private.has_capability('admin')) then
    perform private.raise_error('FORBIDDEN', 'Only an admin can do this.');
  end if;
end;
$$;

create function private.email_delivery_status_impl()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c private.email_config;
begin
  perform private.begin_rpc('email_delivery_status');
  perform private.require_admin();
  select * into c from private.email_config;
  return jsonb_build_object(
    'enabled', private.email_config_active() is not null,
    'provider', c.provider,
    'from_address', nullif(c.from_address, ''),
    'pending', (select count(*) from private.outbox o where o.sent_at is null and o.dead_at is null),
    'failed', (select count(*) from private.outbox o where o.dead_at is not null),
    'sent_last_7_days', (select count(*) from private.outbox o where o.sent_at > now() - interval '7 days'));
end;
$$;
create function public.email_delivery_status()
returns jsonb language sql security invoker set search_path = ''
as $$ select private.email_delivery_status_impl(); $$;

create function private.list_email_failures_impl(max_rows int)
returns table (id uuid, kind text, to_email text, subject text, attempts int, last_error text,
               created_at timestamptz, dead_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.begin_rpc('list_email_failures');
  perform private.require_admin();
  return query
    select o.id, o.kind, o.payload ->> 'to', o.payload ->> 'subject', o.attempts, o.last_error, o.created_at, o.dead_at
      from private.outbox o
     where o.dead_at is not null
     order by o.dead_at desc
     limit least(greatest(coalesce(max_rows, 50), 1), 200);
end;
$$;
create function public.list_email_failures(max_rows int default 50)
returns table (id uuid, kind text, to_email text, subject text, attempts int, last_error text,
               created_at timestamptz, dead_at timestamptz)
language sql security invoker set search_path = ''
as $$ select * from private.list_email_failures_impl(max_rows); $$;

-- Requeues a dead-lettered email (its secrets, e.g. a guest order link, were already removed).
create function private.retry_email_impl(email_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.begin_rpc('retry_email');
  perform private.require_admin();
  perform private.assert_writable();
  update private.outbox o
     set dead_at = null, attempts = 0, solo = true, next_attempt_at = now(), last_error = null
   where o.id = retry_email_impl.email_id and o.dead_at is not null;
  if not found then
    perform private.raise_error('NOT_FOUND', 'No failed email with that id.');
  end if;
end;
$$;
create function public.retry_email(email_id uuid)
returns void language sql security invoker set search_path = ''
as $$ select private.retry_email_impl(email_id); $$;

-- ══ Grants ═════════════════════════════════════════════════════════════════════════════════════════
revoke all on function private.configure_email(text, text, text, text, text) from public, anon, authenticated, service_role;
revoke all on function private.disable_email() from public, anon, authenticated, service_role;
revoke all on function private.dispatch_outbox() from public, anon, authenticated, service_role;
revoke all on function private.outbox_send(private.email_config, private.outbox[]) from public, anon, authenticated, service_role;
revoke all on function private.outbox_fail(uuid[], text) from public, anon, authenticated, service_role;
revoke all on function private.enqueue_email(text, text, text, text, text, jsonb) from public, anon, authenticated, service_role;
revoke all on function private.email_order_confirmation(uuid, text) from public, anon, authenticated, service_role;

grant execute on function private.create_order_with_confirmation(jsonb, jsonb, uuid) to anon, authenticated;
grant execute on function
  private.set_email_notifications_impl(boolean), public.set_email_notifications(boolean),
  private.email_delivery_status_impl(), public.email_delivery_status(),
  private.list_email_failures_impl(int), public.list_email_failures(int),
  private.retry_email_impl(uuid), public.retry_email(uuid)
  to authenticated;
