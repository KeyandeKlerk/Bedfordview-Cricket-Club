-- Modules, checkpoint 1.1 (docs/superpowers/specs/2026-12-16-modules-teams-regions-design.md).
-- A module that is off takes no new work, but work already under way can be finished and nothing is deleted.

-- The modules this club has, for everyone: visitors need it for the menu and cannot read club_entitlements (which also
-- holds the plan and billing state). Names only, in known_features() order.
create function public.enabled_modules()
returns text[]
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(array_agg(f.k order by f.i), '{}'::text[])
    from unnest(private.known_features()) with ordinality f(k, i)
   where private.feature_enabled(f.k);
$$;
grant execute on function private.known_features() to anon, authenticated;
grant execute on function public.enabled_modules() to anon, authenticated;

-- ══ Existing orders can be finished with the shop off ══════════════════════════════════════════════
-- create_order still needs the shop. Paying, fulfilling, cancelling, refunding and proof of payment for an order that
-- exists do not (reverses the rule of 20261204000500); a suspended club still refuses them all.
create or replace function private.lock_order_for(rpc text, cap text, order_id uuid)
returns public.orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.orders;
begin
  perform private.begin_rpc(rpc);
  if (select auth.uid()) is null then
    perform private.raise_error('NOT_AUTHENTICATED', 'Sign in required.');
  end if;
  if not (select private.has_capability(cap::public.capability)) then
    perform private.raise_error('FORBIDDEN', 'You do not have permission for this action.');
  end if;
  perform private.assert_writable();
  select * into o from public.orders x where x.id = lock_order_for.order_id for update;
  if not found then
    perform private.raise_error('NOT_FOUND', 'Order not found.');
  end if;
  return o;
end;
$$;

create or replace function private.request_payment_proof_upload_impl(order_id uuid, token text, content_type text, size_bytes int)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.orders;
  ext text;
  p text;
begin
  perform private.begin_rpc('request_payment_proof_upload');
  perform private.assert_writable();
  perform private.check_rate_limit('payment_proof_upload', 10, interval '1 hour');
  ext := case content_type when 'application/pdf' then 'pdf' when 'image/jpeg' then 'jpg' when 'image/png' then 'png' end;
  if ext is null then
    perform private.raise_error('INVALID_INPUT', 'Proof of payment must be a PDF, JPEG or PNG file.');
  end if;
  if size_bytes is null or size_bytes < 1 or size_bytes > 5242880 then
    perform private.raise_error('INVALID_INPUT', 'Proof of payment must be at most 5 MB.');
  end if;
  o := private.proof_order_for(order_id, token);
  delete from private.proof_files f where f.order_id = o.id and f.state = 'ticket';
  p := o.id || '/' || gen_random_uuid() || '.' || ext;
  insert into private.proof_files (path, order_id, state, content_type, expires_at)
  values (p, o.id, 'ticket', content_type, now() + interval '15 minutes');
  return jsonb_build_object('path', p);
end;
$$;

create or replace function private.attach_payment_proof_impl(order_id uuid, token text, file_path text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.orders;
  t private.proof_files;
  obj record;
  prev text;
  uploaded timestamptz := now();
  staff uuid;
begin
  perform private.begin_rpc('attach_payment_proof');
  perform private.assert_writable();
  o := private.proof_order_for(order_id, token);
  select * into t from private.proof_files f
   where f.path = attach_payment_proof_impl.file_path and f.order_id = o.id and f.state = 'ticket' and f.expires_at > now();
  if not found then
    perform private.raise_error('INVALID_INPUT', 'That upload is no longer valid. Please choose the file again.');
  end if;
  select (so.metadata ->> 'mimetype') as mime, (so.metadata ->> 'size')::bigint as size into obj
    from storage.objects so where so.bucket_id = 'payment-proofs' and so.name = t.path;
  if not found then
    perform private.raise_error('INVALID_INPUT', 'The file was not uploaded. Please try again.');
  end if;
  if obj.mime is distinct from t.content_type or coalesce(obj.size, 0) not between 1 and 5242880 then
    perform private.raise_error('INVALID_INPUT', 'Proof of payment must be a PDF, JPEG or PNG file of at most 5 MB.');
  end if;

  prev := o.proof_path;
  update public.orders x
     set proof_path = t.path, proof_content_type = t.content_type, proof_uploaded_at = uploaded
   where x.id = o.id;
  delete from private.proof_files f where f.path = t.path;
  if prev is not null then
    insert into private.proof_files (path, order_id, state, expires_at)
    values (prev, o.id, 'retired', now() + interval '7 days')
    on conflict (path) do nothing;
  end if;

  -- Shop/admin staff: in-app notification (and email unless they opted out), one per upload.
  for staff in select distinct r.user_id from public.user_roles r where r.role in ('shop', 'admin') loop
    perform private.notify(staff, 'order_proof', 'Proof of payment uploaded',
      o.customer_name || ' uploaded proof of payment for order ' || o.reference || '.',
      jsonb_build_object('order_id', o.id, 'reference', o.reference),
      'order_proof:' || o.id || ':' || to_char(uploaded at time zone 'UTC', 'YYYYMMDDHH24MISSUS') || ':' || staff);
  end loop;
  return jsonb_build_object('previous_path', prev, 'uploaded_at', uploaded);
end;
$$;

-- ══ Reminders stop while their module is off ═══════════════════════════════════════════════════════
create or replace function private.send_membership_reminders()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  n int := 0;
  days int;
begin
  if not private.feature_enabled('shop') then
    return 0;
  end if;
  for r in
    select m.id, m.player_id, m.tier, m.valid_until,
           case when m.valid_until <= now() + interval '7 days' then '7' else '30' end as stage
      from public.memberships m
      join public.players p on p.id = m.player_id and p.archived_at is null
     where m.status = 'active'
       and m.valid_until > now() and m.valid_until <= now() + interval '30 days'
       and not exists (select 1 from public.memberships x where x.player_id = m.player_id and x.status = 'pending')
  loop
    days := greatest(ceil(extract(epoch from (r.valid_until - now())) / 86400)::int, 1);
    perform private.notify_player(r.player_id, 'membership_expiring',
      'Membership renewal due',
      'The ' || r.tier || ' membership for ' || (select p.first_name || ' ' || p.last_name from public.players p where p.id = r.player_id)
        || ' ends in ' || days || case when days = 1 then ' day' else ' days' end
        || ' (' || to_char(r.valid_until at time zone (select s.timezone from public.club_settings s limit 1), 'FMDD Mon YYYY')
        || '). Renew in the shop; the new year starts when the current one ends.',
      jsonb_build_object('membership_id', r.id, 'player_id', r.player_id, 'valid_until', r.valid_until, 'stage', r.stage),
      'membership_expiring:' || r.id || ':' || r.stage);
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- Memberships still end with the shop off; the notice ("Renew it in the shop") is not sent.
create or replace function private.expire_memberships()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
begin
  for r in
    update public.memberships m set status = 'expired'
     where m.status = 'active' and m.valid_until < now()
    returning m.id, m.player_id, m.tier
  loop
    if private.feature_enabled('shop') and not private.has_active_membership(r.player_id) then
      perform private.notify_player(r.player_id, 'membership_expired', 'Membership ended',
        'The ' || r.tier || ' membership for '
          || (select p.first_name || ' ' || p.last_name from public.players p where p.id = r.player_id)
          || ' has ended. Renew it in the shop.',
        jsonb_build_object('membership_id', r.id, 'player_id', r.player_id),
        'membership_expired:' || r.id);
    end if;
  end loop;
end;
$$;

create or replace function private.send_safeguarding_reminders()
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
  if not private.feature_enabled('juniors') then
    return 0;
  end if;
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
