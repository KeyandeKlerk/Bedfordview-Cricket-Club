-- Commerce: products, orders (manual EFT), memberships. Orders and memberships have NO client write grants:
-- every change goes through the RPCs below, so a client can never create a paid order, extend a membership
-- twice, or act as shop staff without the `shop` capability. mark_order_paid activates the membership in the
-- same transaction.

-- ══ products ═══════════════════════════════════════════════════════════════════════════════════════
create table public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> '' and length(name) <= 200),
  description text check (description is null or length(description) <= 2000),
  category text not null check (category in ('kit','membership')),
  membership_tier text check (membership_tier is null or btrim(membership_tier) <> ''),
  price_cents int not null check (price_cents >= 0),
  sizes text[],
  image_path text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((category = 'membership') = (membership_tier is not null))
);
create trigger products_updated_at before update on public.products
  for each row execute function private.set_updated_at();
alter table public.products enable row level security;

grant select on public.products to anon, authenticated;
grant insert (name, description, category, membership_tier, price_cents, sizes, image_path, is_active)
  on public.products to authenticated;
grant update (name, description, category, membership_tier, price_cents, sizes, image_path, is_active)
  on public.products to authenticated;
grant delete on public.products to authenticated;
grant select, insert, update, delete on public.products to service_role;

create policy products_select_active on public.products for select to anon, authenticated using (is_active);
create policy products_select_staff on public.products for select to authenticated
  using ((select private.has_capability('shop')));
create policy products_insert on public.products for insert to authenticated
  with check ((select private.has_capability('shop')) and (select private.club_writable())
              and (select private.feature_enabled('shop')));
create policy products_update on public.products for update to authenticated
  using ((select private.has_capability('shop')) and (select private.club_writable())
         and (select private.feature_enabled('shop')))
  with check ((select private.has_capability('shop')) and (select private.club_writable())
              and (select private.feature_enabled('shop')));
create policy products_delete on public.products for delete to authenticated
  using ((select private.has_capability('admin')) and (select private.club_writable())
         and (select private.feature_enabled('shop')));

-- ══ orders ═════════════════════════════════════════════════════════════════════════════════════════
create sequence public.order_reference_seq;

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  user_id uuid references auth.users(id) on delete set null,
  player_id uuid references public.players(id) on delete restrict,
  customer_name text not null check (btrim(customer_name) <> '' and length(customer_name) <= 120),
  customer_email text not null check (length(customer_email) <= 254),
  customer_phone text check (customer_phone is null or length(customer_phone) <= 40),
  shipping_address text check (shipping_address is null or length(shipping_address) <= 500),
  status text not null default 'pending_payment'
    check (status in ('pending_payment','paid','fulfilled','cancelled','refunded')),
  amount_total_cents int not null check (amount_total_cents >= 0),
  guest_token_hash text unique check (guest_token_hash is null or length(guest_token_hash) = 64),
  payment_ref text check (payment_ref is null or length(payment_ref) <= 200),
  status_note text check (status_note is null or length(status_note) <= 500),
  paid_at timestamptz,
  fulfilled_at timestamptz,
  cancelled_at timestamptz,
  refunded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger orders_updated_at before update on public.orders
  for each row execute function private.set_updated_at();
create index orders_user_id_idx on public.orders (user_id);
create index orders_player_id_idx on public.orders (player_id);
create index orders_status_idx on public.orders (status);
alter table public.orders enable row level security;

-- Column-level grant: the token hash is never readable by clients.
grant select (id, reference, user_id, player_id, customer_name, customer_email, customer_phone, shipping_address,
              status, amount_total_cents, payment_ref, status_note, paid_at, fulfilled_at, cancelled_at,
              refunded_at, created_at)
  on public.orders to authenticated;
grant select, insert, update, delete on public.orders to service_role;
create policy orders_select on public.orders for select to authenticated
  using (user_id = (select auth.uid())
         or player_id in (select private.guardian_player_ids())
         or (select private.has_capability('shop')));

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  size text,
  qty int not null check (qty between 1 and 20),
  unit_price_cents int not null check (unit_price_cents >= 0)
);
create index order_items_order_id_idx on public.order_items (order_id);
create index order_items_product_id_idx on public.order_items (product_id);
alter table public.order_items enable row level security;
grant select on public.order_items to authenticated;
grant select, insert, update, delete on public.order_items to service_role;
-- Visibility follows the parent order (RLS on orders applies inside the subquery).
create policy order_items_select on public.order_items for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id));

-- ══ memberships ════════════════════════════════════════════════════════════════════════════════════
create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  player_id uuid not null references public.players(id) on delete restrict,
  order_id uuid references public.orders(id) on delete set null,
  tier text not null check (btrim(tier) <> ''),
  status text not null default 'pending' check (status in ('pending','active','expired','cancelled')),
  valid_from timestamptz,
  valid_until timestamptz,
  -- A renewal records the period it superseded so a refund can restore it.
  renews_membership_id uuid references public.memberships(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status not in ('active','expired') or (valid_from is not null and valid_until is not null)),
  check (valid_until is null or valid_from is null or valid_until > valid_from)
);
create trigger memberships_updated_at before update on public.memberships
  for each row execute function private.set_updated_at();
create unique index memberships_one_active_per_player on public.memberships (player_id) where status = 'active';
create unique index memberships_order_id_key on public.memberships (order_id) where order_id is not null;
create index memberships_user_id_idx on public.memberships (user_id);
create index memberships_player_id_idx on public.memberships (player_id);
create index memberships_renews_idx on public.memberships (renews_membership_id);
alter table public.memberships enable row level security;
grant select on public.memberships to authenticated;
grant select, insert, update, delete on public.memberships to service_role;
create policy memberships_select on public.memberships for select to authenticated
  using (user_id = (select auth.uid())
         or player_id in (select private.guardian_player_ids())
         or (select private.has_capability('shop')));

-- ══ Membership rule (replaces the Task 11 stub) ════════════════════════════════════════════════════
-- Any active, unexpired membership held for the player counts, whoever bought it.
create or replace function private.has_active_membership(player_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
     where m.player_id = has_active_membership.player_id
       and m.status = 'active' and m.valid_until > now());
$$;

-- Coach/admin/shop see every player; self and guardians see their own. No names, so no junior leak.
create function private.player_membership_status_rows()
returns table (player_id uuid, is_member boolean, tier text, valid_until timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id,
         m.id is not null,
         m.tier,
         m.valid_until
    from public.players p
    left join public.memberships m
      on m.player_id = p.id and m.status = 'active' and m.valid_until > now()
   where p.archived_at is null
     and ((select private.has_capability('coach')) or (select private.has_capability('shop'))
          or p.id in (select private.guardian_player_ids()));
$$;
create view public.player_membership_status with (security_invoker = true) as
  select player_id, is_member, tier, valid_until from private.player_membership_status_rows();
grant execute on function private.player_membership_status_rows() to authenticated, service_role;
grant select on public.player_membership_status to authenticated, service_role;

-- ══ Helpers ════════════════════════════════════════════════════════════════════════════════════════
create function private.notify_order(o public.orders, kind text, title text, body text)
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
  end if;
end;
$$;

create function private.base64url(b bytea)
returns text
language sql
immutable
set search_path = ''
as $$
  select translate(replace(replace(encode(b, 'base64'), E'\n', ''), '=', ''), '+/', '-_');
$$;

create function private.hash_guest_token(token text)
returns text
language sql
immutable
set search_path = ''
as $$
  select encode(extensions.digest(token, 'sha256'), 'hex');
$$;

-- ══ create_order ═══════════════════════════════════════════════════════════════════════════════════
-- items: [{product_id, size?, qty}]; any client-sent price is ignored. customer: {name, email, phone?, shipping_address?}.
create function private.create_order_impl(items jsonb, customer jsonb, player_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  cust_name text;
  cust_email text;
  cust_phone text;
  cust_addr text;
  it jsonb;
  prod public.products;
  pid uuid;
  sz text;
  q int;
  lines jsonb := '[]'::jsonb;
  seen text[] := array[]::text[];
  total bigint := 0;
  mem_products int := 0;
  mem_tier text;
  s public.club_settings;
  tz_year int;
  oid uuid := gen_random_uuid();
  ref text;
  seq_n bigint;
  token text;
  pl uuid := create_order_impl.player_id;
begin
  perform private.begin_rpc('create_order');
  perform private.assert_writable('shop');
  perform private.check_rate_limit('create_order', 10, interval '1 hour');

  if items is null or jsonb_typeof(items) <> 'array' or jsonb_array_length(items) not between 1 and 20 then
    perform private.raise_error('INVALID_INPUT', 'An order needs between 1 and 20 line items.');
  end if;
  if customer is null or jsonb_typeof(customer) <> 'object' then
    perform private.raise_error('INVALID_INPUT', 'Customer details are required.');
  end if;
  cust_name := btrim(coalesce(customer ->> 'name', ''));
  cust_email := btrim(coalesce(customer ->> 'email', ''));
  cust_phone := nullif(btrim(coalesce(customer ->> 'phone', '')), '');
  cust_addr := nullif(btrim(coalesce(customer ->> 'shipping_address', '')), '');
  if cust_name = '' or length(cust_name) > 120 then
    perform private.raise_error('INVALID_INPUT', 'Name is required (at most 120 characters).');
  end if;
  if length(cust_email) > 254 or cust_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    perform private.raise_error('INVALID_INPUT', 'A valid email address is required.');
  end if;
  if length(coalesce(cust_phone, '')) > 40 then
    perform private.raise_error('INVALID_INPUT', 'Phone number is too long.');
  end if;
  if length(coalesce(cust_addr, '')) > 500 then
    perform private.raise_error('INVALID_INPUT', 'Shipping address is too long (at most 500 characters).');
  end if;

  for it in select * from jsonb_array_elements(items) loop
    if jsonb_typeof(it) <> 'object' then
      perform private.raise_error('INVALID_INPUT', 'Invalid line item.');
    end if;
    begin
      pid := (it ->> 'product_id')::uuid;
      q := (it ->> 'qty')::int;
    exception when others then
      perform private.raise_error('INVALID_INPUT', 'Invalid product or quantity.');
    end;
    sz := nullif(btrim(coalesce(it ->> 'size', '')), '');
    if q is null or q not between 1 and 20 then
      perform private.raise_error('INVALID_INPUT', 'Quantity must be between 1 and 20.');
    end if;
    select * into prod from public.products x where x.id = pid and x.is_active;
    if not found then
      perform private.raise_error('INVALID_INPUT', 'A product is not available.');
    end if;
    if prod.sizes is null or cardinality(prod.sizes) = 0 then
      if sz is not null then
        perform private.raise_error('INVALID_INPUT', 'This product has no sizes.');
      end if;
    elsif sz is null or sz <> all (prod.sizes) then
      perform private.raise_error('INVALID_INPUT', 'Choose a valid size for ' || prod.name || '.');
    end if;
    if (pid::text || ':' || coalesce(sz, '')) = any (seen) then
      perform private.raise_error('INVALID_INPUT', 'Duplicate line item; combine quantities.');
    end if;
    seen := seen || (pid::text || ':' || coalesce(sz, ''));
    if prod.category = 'membership' then
      mem_products := mem_products + 1;
      mem_tier := prod.membership_tier;
      if q <> 1 then
        perform private.raise_error('INVALID_INPUT', 'A membership can only be bought once per order.');
      end if;
    end if;
    total := total + prod.price_cents::bigint * q;
    lines := lines || jsonb_build_object('product_id', pid, 'size', sz, 'qty', q, 'price', prod.price_cents);
  end loop;
  if mem_products > 1 then
    perform private.raise_error('INVALID_INPUT', 'Only one membership per order.');
  end if;
  if total > 2000000000 then
    perform private.raise_error('INVALID_INPUT', 'Order total is too large.');
  end if;

  if mem_products = 1 then
    if uid is null then
      perform private.raise_error('NOT_AUTHENTICATED', 'Sign in to buy a membership.');
    end if;
    if pl is null then
      perform private.raise_error('INVALID_INPUT', 'Choose the player this membership is for.');
    end if;
  end if;
  if pl is not null then
    if uid is null then
      perform private.raise_error('NOT_AUTHENTICATED', 'Sign in to order for a player.');
    end if;
    if pl not in (select private.actable_player_ids()) then
      perform private.raise_error('FORBIDDEN', 'You cannot order for this player.');
    end if;
  end if;

  select * into s from public.club_settings limit 1;
  tz_year := extract(year from (now() at time zone s.timezone))::int;
  seq_n := nextval('public.order_reference_seq');
  ref := s.order_ref_prefix || '-' || tz_year || '-' || (case when seq_n < 100000 then lpad(seq_n::text, 5, '0') else seq_n::text end);
  if uid is null then
    token := private.base64url(extensions.gen_random_bytes(32));
  end if;

  insert into public.orders (id, reference, user_id, player_id, customer_name, customer_email, customer_phone,
                             shipping_address, amount_total_cents, guest_token_hash)
  values (oid, ref, uid, pl, cust_name, cust_email, cust_phone, cust_addr, total::int,
          case when token is not null then private.hash_guest_token(token) end);
  insert into public.order_items (order_id, product_id, size, qty, unit_price_cents)
  select oid, (l ->> 'product_id')::uuid, l ->> 'size', (l ->> 'qty')::int, (l ->> 'price')::int
    from jsonb_array_elements(lines) l;
  if mem_products = 1 then
    insert into public.memberships (user_id, player_id, order_id, tier, status)
    values (uid, pl, oid, mem_tier, 'pending');
  end if;
  return jsonb_build_object('order_id', oid, 'reference', ref, 'guest_access_token', token);
end;
$$;

-- ══ get_order_by_token ═════════════════════════════════════════════════════════════════════════════
create function private.get_order_by_token_impl(token text)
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
  -- Always hash and look up (the same work for any input); the raw token is never compared or stored.
  select * into o from public.orders x
   where x.guest_token_hash = private.hash_guest_token(coalesce(token, ''))
     and x.guest_token_hash is not null;
  if not found then
    -- Return NULL rather than raising: an exception would roll back the rate-limit increment above.
    return null;
  end if;
  select * into s from public.club_settings limit 1;
  return jsonb_build_object(
    'order', jsonb_build_object(
      'id', o.id, 'reference', o.reference, 'status', o.status,
      'customer_name', o.customer_name, 'customer_email', o.customer_email,
      'shipping_address', o.shipping_address, 'amount_total_cents', o.amount_total_cents,
      'payment_ref', o.payment_ref, 'created_at', o.created_at, 'paid_at', o.paid_at,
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

comment on function private.get_order_by_token_impl(text) is
  'Returns the order, items, bank details and currency for a guest token, or NULL for an unknown or malformed token (never raises NOT_FOUND, so failed lookups still count toward the 30/hour rate limit and RATE_LIMITED is the only error).';

-- ══ State transitions ══════════════════════════════════════════════════════════════════════════════
-- Shared guard: signed in, holds the capability, club writable. Returns the locked order.
create function private.lock_order_for(rpc text, cap text, order_id uuid)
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

create function private.mark_order_paid_impl(order_id uuid, payment_ref text)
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
begin
  perform private.begin_rpc('mark_order_paid');
  o := private.lock_order_for('mark_order_paid', 'shop', order_id);
  if length(coalesce(ref, '')) > 200 then
    perform private.raise_error('INVALID_INPUT', 'Payment reference is too long.');
  end if;
  if o.status <> 'pending_payment' then
    perform private.raise_error('INVALID_TRANSITION', 'Only an order awaiting payment can be marked paid.');
  end if;
  update public.orders x set status = 'paid', paid_at = now(), payment_ref = ref where x.id = o.id;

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
  perform private.notify_order(o, 'paid', 'Payment received',
    'We have received your payment for order ' || o.reference || '.');
end;
$$;

create function private.fulfil_order_impl(order_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.orders;
begin
  perform private.begin_rpc('fulfil_order');
  o := private.lock_order_for('fulfil_order', 'shop', order_id);
  if o.status <> 'paid' then
    perform private.raise_error('INVALID_TRANSITION', 'Only a paid order can be fulfilled.');
  end if;
  update public.orders x set status = 'fulfilled', fulfilled_at = now() where x.id = o.id;
end;
$$;

create function private.cancel_order_impl(order_id uuid, reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.orders;
  note text := nullif(btrim(coalesce(reason, '')), '');
begin
  perform private.begin_rpc('cancel_order');
  o := private.lock_order_for('cancel_order', 'shop', order_id);
  if length(coalesce(note, '')) > 500 then
    perform private.raise_error('INVALID_INPUT', 'Reason is too long.');
  end if;
  if o.status <> 'pending_payment' then
    perform private.raise_error('INVALID_TRANSITION', 'Only an order awaiting payment can be cancelled.');
  end if;
  update public.orders x set status = 'cancelled', cancelled_at = now(), status_note = note where x.id = o.id;
  update public.memberships m set status = 'cancelled' where m.order_id = o.id and m.status = 'pending';
  perform private.notify_order(o, 'cancelled', 'Order cancelled', 'Order ' || o.reference || ' was cancelled.');
end;
$$;

create function private.refund_order_impl(order_id uuid, reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.orders;
  note text := nullif(btrim(coalesce(reason, '')), '');
  mem public.memberships;
  mem_player uuid;
  prev public.memberships;
begin
  perform private.begin_rpc('refund_order');
  o := private.lock_order_for('refund_order', 'admin', order_id);
  if length(coalesce(note, '')) > 500 then
    perform private.raise_error('INVALID_INPUT', 'Reason is too long.');
  end if;
  if o.status not in ('paid', 'fulfilled') then
    perform private.raise_error('INVALID_TRANSITION', 'Only a paid or fulfilled order can be refunded.');
  end if;
  -- Advisory lock before any membership row lock (same order as mark_order_paid).
  select m.player_id into mem_player from public.memberships m
   where m.order_id = o.id and m.status in ('pending','active','expired');
  if mem_player is not null then
    perform pg_advisory_xact_lock(hashtext('membership:' || mem_player::text));
    select * into mem from public.memberships m
     where m.order_id = o.id and m.status in ('pending','active','expired') for update;
  end if;
  if mem.id is not null then
    -- Only the latest membership in a renewal chain can be refunded; later renewals go first.
    if exists (select 1 from public.memberships m where m.renews_membership_id = mem.id and m.status <> 'cancelled') then
      perform private.raise_error('INVALID_TRANSITION', 'Refund the later renewal first.');
    end if;
  end if;
  update public.orders x set status = 'refunded', refunded_at = now(), status_note = note where x.id = o.id;
  if mem.id is not null then
    update public.memberships m set status = 'cancelled' where m.id = mem.id;
    -- Undo a renewal: walk past cancelled links to the nearest live predecessor and restore it if unlapsed.
    prev.id := mem.renews_membership_id;
    while prev.id is not null loop
      select * into prev from public.memberships m where m.id = prev.id;
      exit when prev.status <> 'cancelled';
      prev.id := prev.renews_membership_id;
    end loop;
    if prev.id is not null and prev.status = 'expired' and prev.valid_until > now()
       and not exists (select 1 from public.memberships a where a.player_id = mem.player_id and a.status = 'active') then
      update public.memberships m set status = 'active' where m.id = prev.id;
    end if;
  end if;
  perform private.notify_order(o, 'refunded', 'Order refunded', 'Order ' || o.reference || ' was refunded.');
end;
$$;

-- ══ Expiry cron ════════════════════════════════════════════════════════════════════════════════════
create function private.expire_memberships()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.memberships m set status = 'expired' where m.status = 'active' and m.valid_until < now();
$$;
select cron.schedule('membership-expiry', '30 0 * * *',
  $$select set_config('app.source', 'cron:membership_expiry', true); select private.expire_memberships();$$);

-- ══ Public RPC wrappers ════════════════════════════════════════════════════════════════════════════
create function public.create_order(items jsonb, customer jsonb, player_id uuid default null)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.create_order_impl(items, customer, player_id); $$;
create function public.get_order_by_token(token text)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.get_order_by_token_impl(token); $$;
create function public.mark_order_paid(order_id uuid, payment_ref text)
returns void language sql security invoker set search_path = ''
as $$ select private.mark_order_paid_impl(order_id, payment_ref); $$;
create function public.fulfil_order(order_id uuid)
returns void language sql security invoker set search_path = ''
as $$ select private.fulfil_order_impl(order_id); $$;
create function public.cancel_order(order_id uuid, reason text)
returns void language sql security invoker set search_path = ''
as $$ select private.cancel_order_impl(order_id, reason); $$;
create function public.refund_order(order_id uuid, reason text)
returns void language sql security invoker set search_path = ''
as $$ select private.refund_order_impl(order_id, reason); $$;

grant execute on function private.create_order_impl(jsonb, jsonb, uuid) to anon, authenticated;
grant execute on function private.get_order_by_token_impl(text) to anon, authenticated;
grant execute on function private.mark_order_paid_impl(uuid, text) to authenticated;
grant execute on function private.fulfil_order_impl(uuid) to authenticated;
grant execute on function private.cancel_order_impl(uuid, text) to authenticated;
grant execute on function private.refund_order_impl(uuid, text) to authenticated;
grant execute on function public.create_order(jsonb, jsonb, uuid) to anon, authenticated;
grant execute on function public.get_order_by_token(text) to anon, authenticated;
grant execute on function public.mark_order_paid(uuid, text) to authenticated;
grant execute on function public.fulfil_order(uuid) to authenticated;
grant execute on function public.cancel_order(uuid, text) to authenticated;
grant execute on function public.refund_order(uuid, text) to authenticated;
