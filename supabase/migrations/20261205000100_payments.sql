-- P4-3 payments (no gateway): proof-of-payment upload, reconciliation details at mark-paid, emailed receipt.
--
--  * Proof of payment: a PDF/JPEG/PNG (<= 5 MB) in the PRIVATE `payment-proofs` bucket. The buyer (signed in, or a
--    guest holding the order token) first asks an RPC for an upload ticket (authorises by owner / token, order must
--    be awaiting payment, rate limited); the bucket's insert policy only lets a path with a live ticket be written,
--    so there is no open write access. A second RPC attaches the uploaded file to the order and tells staff.
--    Only the buyer (RLS on orders) and shop/admin can read a file, through signed URLs. A replaced file's path is
--    "retired", which is the only thing the delete policy allows removing.
--  * mark_order_paid records amount received, payment date, method and bank reference; an amount that differs from
--    the order total needs a note (AMOUNT_MISMATCH otherwise). The old two-argument call keeps working.
--  * Receipt: marking an order paid emails the buyer (member or guest) a receipt with amount, date, method and
--    reference, instead of the bare "payment received" line.

-- ══ orders: payment + proof columns ════════════════════════════════════════════════════════════════
alter table public.orders
  add column payment_method text check (payment_method is null or payment_method in ('eft','cash','card','other')),
  add column payment_amount_cents int check (payment_amount_cents is null or payment_amount_cents >= 0),
  add column payment_date date,
  add column payment_note text check (payment_note is null or length(payment_note) <= 500),
  add column proof_path text check (proof_path is null or length(proof_path) <= 200),
  add column proof_content_type text check (proof_content_type is null
    or proof_content_type in ('application/pdf','image/jpeg','image/png')),
  add column proof_uploaded_at timestamptz;

-- Orders paid before this migration were EFT, for the full total, on the day they were marked paid.
update public.orders o
   set payment_method = 'eft',
       payment_amount_cents = o.amount_total_cents,
       payment_date = (o.paid_at at time zone (select s.timezone from public.club_settings s limit 1))::date
 where o.paid_at is not null;

alter table public.orders add constraint orders_paid_has_payment_details
  check (paid_at is null or (payment_method is not null and payment_amount_cents is not null and payment_date is not null));
alter table public.orders add constraint orders_proof_complete
  check ((proof_path is null) = (proof_uploaded_at is null) and (proof_path is null) = (proof_content_type is null));

create index orders_proof_path_idx on public.orders (proof_path) where proof_path is not null;
create index orders_payment_date_idx on public.orders (payment_date) where payment_date is not null;

grant select (payment_method, payment_amount_cents, payment_date, payment_note, proof_path, proof_content_type,
              proof_uploaded_at)
  on public.orders to authenticated;

-- ══ Upload tickets / retired files (private) ═══════════════════════════════════════════════════════
create table private.proof_files (
  path text primary key,
  order_id uuid not null references public.orders (id) on delete cascade,
  state text not null check (state in ('ticket', 'retired')),
  content_type text,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index proof_files_order_id_idx on private.proof_files (order_id);
create index proof_files_expires_idx on private.proof_files (expires_at);
alter table private.proof_files enable row level security;

create function private.proof_upload_allowed(object_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from private.proof_files f
                  where f.path = object_name and f.state = 'ticket' and f.expires_at > now());
$$;

create function private.proof_file_retired(object_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from private.proof_files f where f.path = object_name and f.state = 'retired');
$$;

grant execute on function private.proof_upload_allowed(text), private.proof_file_retired(text) to anon, authenticated;

select cron.schedule('payment-proof-cleanup', '45 * * * *',
  $$select set_config('app.source', 'cron:payment_proof_cleanup', true); delete from private.proof_files where expires_at < now();$$);

-- ══ Storage: private bucket ════════════════════════════════════════════════════════════════════════
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payment-proofs', 'payment-proofs', false, 5242880, array['application/pdf', 'image/jpeg', 'image/png']);

-- Write: only a path that holds a live upload ticket (issued by request_payment_proof_upload to an authorised buyer).
create policy payment_proofs_insert on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'payment-proofs' and (select private.proof_upload_allowed(name)));
-- Read: whoever can read the order that carries this file (the buyer, a guardian, shop/admin).
create policy payment_proofs_select on storage.objects for select to authenticated
  using (bucket_id = 'payment-proofs'
         and exists (select 1 from public.orders o where o.proof_path = name));
-- Remove: only files an upload has replaced. The storage API selects a row before deleting it, so a replaced file is
-- also visible (to whoever holds its unguessable path, which only the replacing client was given) until it is removed.
create policy payment_proofs_select_retired on storage.objects for select to anon, authenticated
  using (bucket_id = 'payment-proofs' and (select private.proof_file_retired(name)));
create policy payment_proofs_delete on storage.objects for delete to anon, authenticated
  using (bucket_id = 'payment-proofs' and (select private.proof_file_retired(name)));

-- ══ Authorisation shared by the two upload RPCs ════════════════════════════════════════════════════
-- Locks and returns the order the caller may attach proof to: a guest by token, otherwise the signed-in buyer (or a
-- guardian of the player it was ordered for). Anything else is NOT_FOUND (never reveals that an order exists).
create function private.proof_order_for(order_id uuid, token text)
returns public.orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  o public.orders;
begin
  if nullif(token, '') is not null then
    select * into o from public.orders x
     where x.id = proof_order_for.order_id and x.guest_token_hash is not null
       and x.guest_token_hash = private.hash_guest_token(token)
       for update;
  elsif uid is not null then
    select * into o from public.orders x
     where x.id = proof_order_for.order_id
       and (x.user_id = uid or x.player_id in (select private.actable_player_ids()))
       for update;
  end if;
  if o.id is null then
    perform private.raise_error('NOT_FOUND', 'Order not found.');
  end if;
  if o.status <> 'pending_payment' then
    perform private.raise_error('INVALID_TRANSITION', 'Proof of payment can only be added while the order awaits payment.');
  end if;
  return o;
end;
$$;

create function private.request_payment_proof_upload_impl(order_id uuid, token text, content_type text, size_bytes int)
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
  perform private.assert_writable('shop');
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

create function private.attach_payment_proof_impl(order_id uuid, token text, file_path text)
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
  perform private.assert_writable('shop');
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

create function public.request_payment_proof_upload(order_id uuid, token text, content_type text, size_bytes int)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.request_payment_proof_upload_impl(order_id, token, content_type, size_bytes); $$;
create function public.attach_payment_proof(order_id uuid, token text, file_path text)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.attach_payment_proof_impl(order_id, token, file_path); $$;

revoke all on function private.proof_order_for(uuid, text) from public, anon, authenticated, service_role;
grant execute on function private.request_payment_proof_upload_impl(uuid, text, text, int) to anon, authenticated;
grant execute on function private.attach_payment_proof_impl(uuid, text, text) to anon, authenticated;
grant execute on function public.request_payment_proof_upload(uuid, text, text, int) to anon, authenticated;
grant execute on function public.attach_payment_proof(uuid, text, text) to anon, authenticated;

-- ══ Guest order view: proof + payment date ═════════════════════════════════════════════════════════
create or replace function private.get_order_by_token_impl(token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.orders;
  s public.club_settings;
begin
  perform private.begin_rpc('get_order_by_token');
  perform private.check_rate_limit('get_order_by_token', 30, interval '1 hour');
  select * into o from public.orders x
   where x.guest_token_hash = private.hash_guest_token(coalesce(token, ''))
     and x.guest_token_hash is not null;
  if not found then
    return null;
  end if;
  select * into s from public.club_settings limit 1;
  return jsonb_build_object(
    'order', jsonb_build_object(
      'id', o.id, 'reference', o.reference, 'status', o.status,
      'customer_name', o.customer_name, 'customer_email', o.customer_email,
      'shipping_address', o.shipping_address, 'amount_total_cents', o.amount_total_cents,
      'payment_ref', o.payment_ref, 'created_at', o.created_at, 'paid_at', o.paid_at,
      'payment_date', o.payment_date, 'proof_uploaded_at', o.proof_uploaded_at,
      'fulfilled_at', o.fulfilled_at, 'cancelled_at', o.cancelled_at, 'refunded_at', o.refunded_at),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object('product_id', i.product_id, 'name', p.name, 'size', i.size,
                                          'qty', i.qty, 'unit_price_cents', i.unit_price_cents)
                       order by i.id)
        from public.order_items i join public.products p on p.id = i.product_id
       where i.order_id = o.id), '[]'::jsonb),
    'bank', jsonb_build_object('name', s.bank_name, 'account_name', s.bank_account_name,
                               'account_number', s.bank_account_number, 'branch_code', s.bank_branch_code),
    'currency', s.currency);
end;
$$;

-- ══ Emailed receipt ════════════════════════════════════════════════════════════════════════════════
-- Sent to the address on the order (member or guest) when it is marked paid. Transactional: it ignores the
-- per-user notification opt-out, like the order confirmation. Guests have no account, so the link is the one in
-- their confirmation email (the token is never stored).
create function private.email_order_receipt(order_id uuid)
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
  is_membership boolean;
  valid_until timestamptz;
  link text;
begin
  if cfg is null then
    return;
  end if;
  select * into o from public.orders x where x.id = email_order_receipt.order_id;
  select * into s from public.club_settings limit 1;
  select string_agg(oi.qty || ' × ' || p.name || coalesce(' (' || oi.size || ')', '') || '  '
                    || private.format_money(oi.qty::bigint * oi.unit_price_cents, s.currency), E'\n' order by p.name),
         bool_or(p.category = 'membership')
    into lines, is_membership
    from public.order_items oi join public.products p on p.id = oi.product_id
   where oi.order_id = o.id;
  select m.valid_until into valid_until from public.memberships m where m.order_id = o.id and m.status = 'active';
  link := case
    when o.user_id is null then null
    when is_membership then cfg.site_url || '/membership/order/' || o.id
    else cfg.site_url || '/shop/order/' || o.id end;
  perform private.enqueue_email(o.customer_email, 'Receipt for order ' || o.reference,
    'Hi ' || o.customer_name || E',\n\nThank you, we have received your payment for order ' || o.reference || E'.\n\n'
      || E'RECEIPT\n'
      || 'Order: ' || o.reference || E'\n'
      || 'Amount received: ' || private.format_money(o.payment_amount_cents, s.currency) || E'\n'
      || 'Date received: ' || to_char(o.payment_date, 'FMDD Mon YYYY') || E'\n'
      || 'Payment method: ' || case o.payment_method when 'eft' then 'EFT' when 'cash' then 'Cash'
                                 when 'card' then 'Card' else 'Other' end || E'\n'
      || coalesce('Payment reference: ' || o.payment_ref || E'\n', '')
      || E'\n' || coalesce(lines, '')
      || E'\nOrder total: ' || private.format_money(o.amount_total_cents, s.currency) || E'\n'
      || case when valid_until is not null
              then E'\nYour membership is valid until '
                   || to_char(valid_until at time zone s.timezone, 'FMDD Mon YYYY') || E'.\n' else '' end
      || coalesce(E'\nYour order: ' || link || E'\n', E'\nOpen your order with the link in your order confirmation email.\n')
      || private.email_footer('You get this email because you placed an order at ' || cfg.site_url || '.'),
    'order_receipt', 'order_receipt:' || o.id);
end;
$$;
revoke all on function private.email_order_receipt(uuid) from public, anon, authenticated, service_role;

-- The receipt email replaces the generic one the in-app "Payment received" notification would send.
create or replace function private.email_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  cfg private.email_config := private.email_config_active();
  addr text;
begin
  if cfg is null or new.type = 'order_paid' then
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

-- Staff are told about proof at the orders page (mirrors lib/notifications.ts).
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
  end, '/notifications');
$$;

-- ══ mark_order_paid with reconciliation details ════════════════════════════════════════════════════
drop function public.mark_order_paid(uuid, text);
drop function private.mark_order_paid_impl(uuid, text);

create function private.mark_order_paid_impl(order_id uuid, payment_ref text, payment_method text,
                                             amount_cents int, paid_on date, override_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.orders;
  mem public.memberships;
  cur public.memberships;
  mem_player uuid;
  start_at timestamptz;
  ref text := nullif(btrim(coalesce(payment_ref, '')), '');
  method text := lower(coalesce(nullif(btrim(payment_method), ''), 'eft'));
  tz text := (select s.timezone from public.club_settings s limit 1);
  today date := (now() at time zone tz)::date;
  pdate date := coalesce(paid_on, today);
  note text := nullif(btrim(coalesce(override_note, '')), '');
  amt int;
begin
  perform private.begin_rpc('mark_order_paid');
  o := private.lock_order_for('mark_order_paid', 'shop', order_id);
  if length(coalesce(ref, '')) > 200 then
    perform private.raise_error('INVALID_INPUT', 'Payment reference is too long.');
  end if;
  if method not in ('eft', 'cash', 'card', 'other') then
    perform private.raise_error('INVALID_INPUT', 'Payment method must be EFT, cash, card or other.');
  end if;
  if length(coalesce(note, '')) > 500 then
    perform private.raise_error('INVALID_INPUT', 'The note is too long.');
  end if;
  amt := coalesce(amount_cents, o.amount_total_cents);
  if amt < 0 then
    perform private.raise_error('INVALID_INPUT', 'The amount received cannot be negative.');
  end if;
  if pdate > today then
    perform private.raise_error('INVALID_INPUT', 'The payment date cannot be in the future.');
  end if;
  if pdate < (o.created_at at time zone tz)::date then
    perform private.raise_error('INVALID_INPUT', 'The payment date cannot be before the order was placed.');
  end if;
  if o.status <> 'pending_payment' then
    perform private.raise_error('INVALID_TRANSITION', 'Only an order awaiting payment can be marked paid.');
  end if;
  if amt <> o.amount_total_cents and note is null then
    perform private.raise_error('AMOUNT_MISMATCH', 'The amount received differs from the order total; add a note explaining why.');
  end if;
  update public.orders x
     set status = 'paid', paid_at = now(), payment_ref = ref, payment_method = method,
         payment_amount_cents = amt, payment_date = pdate, payment_note = note
   where x.id = o.id;

  -- Lock order (both here and in refund_order): order row → per-player advisory lock → membership rows. The
  -- advisory lock is taken BEFORE any membership row lock, so a concurrent payment and refund for the same player
  -- cannot deadlock. The player is read unlocked first (the order row lock pins this order's membership).
  select m.player_id into mem_player from public.memberships m where m.order_id = o.id and m.status = 'pending';
  if mem_player is not null then
    perform pg_advisory_xact_lock(hashtext('membership:' || mem_player::text));
    select * into mem from public.memberships m where m.order_id = o.id and m.status = 'pending' for update;
  end if;
  if mem.id is not null then
    -- Serialised per player: extend from the current expiry.
    select * into cur from public.memberships m where m.player_id = mem.player_id and m.status = 'active' for update;
    start_at := greatest(now(), coalesce(cur.valid_until, now()));
    if cur.id is not null then
      update public.memberships m set status = 'expired' where m.id = cur.id;
    end if;
    update public.memberships m
       set status = 'active', valid_from = start_at, valid_until = start_at + interval '1 year',
           renews_membership_id = case when cur.id is not null and cur.valid_until > now() then cur.id end
     where m.id = mem.id;
  end if;

  -- In-app notice for a signed-in buyer (its email is the receipt below); the receipt goes to every buyer.
  perform private.notify(o.user_id, 'order_paid', 'Payment received',
    'We have received your payment of ' || private.format_money(amt, (select s.currency from public.club_settings s limit 1))
      || ' for order ' || o.reference || '.',
    jsonb_build_object('order_id', o.id, 'reference', o.reference),
    'order_paid:' || o.id || ':' || o.user_id);
  perform private.email_order_receipt(o.id);
end;
$$;

create function public.mark_order_paid(order_id uuid, payment_ref text default null, payment_method text default 'eft',
                                       amount_cents int default null, paid_on date default null,
                                       override_note text default null)
returns void language sql security invoker set search_path = ''
as $$ select private.mark_order_paid_impl(order_id, payment_ref, payment_method, amount_cents, paid_on, override_note); $$;

grant execute on function private.mark_order_paid_impl(uuid, text, text, int, date, text) to authenticated;
grant execute on function public.mark_order_paid(uuid, text, text, int, date, text) to authenticated;
