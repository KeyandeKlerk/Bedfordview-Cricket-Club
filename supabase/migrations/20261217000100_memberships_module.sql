-- Memberships are a module of their own, apart from the shop (roadmap 1.2). A product's category decides which module
-- it belongs to. Orders already placed and memberships already held are not affected by either switch.

create or replace function private.known_features()
returns text[]
language sql
immutable
set search_path = ''
as $$ select array['professional_scoring', 'analytics', 'shop', 'memberships', 'juniors'] $$;
comment on function private.known_features() is
  'Module names accepted in club_entitlements.features (mirrors lib/modules.ts MODULES and provisioning KNOWN_FEATURES).';

-- Nothing changes for existing clients: memberships used to be part of the shop.
select set_config('app.source', 'migration:memberships_module', true);
update public.club_entitlements set features = features || jsonb_build_object('memberships', private.feature_enabled('shop'));

create function private.product_module(category text)
returns text
language sql
immutable
set search_path = ''
as $$ select case when category = 'membership' then 'memberships' else 'shop' end $$;
revoke all on function private.product_module(text) from public;
grant execute on function private.product_module(text) to authenticated;

-- Products are managed while their own module is on.
alter policy products_insert on public.products
  with check ((select private.has_capability('shop')) and (select private.club_writable())
         and private.feature_enabled(private.product_module(category)));
alter policy products_update on public.products
  using ((select private.has_capability('shop')) and (select private.club_writable())
         and private.feature_enabled(private.product_module(category)))
  with check ((select private.has_capability('shop')) and (select private.club_writable())
         and private.feature_enabled(private.product_module(category)));
alter policy products_delete on public.products
  using ((select private.has_capability('admin')) and (select private.club_writable())
         and private.feature_enabled(private.product_module(category)));

-- ══ Orders: every line is checked against its product's module ═════════════════════════════════════
create or replace function private.create_order_impl(items jsonb, customer jsonb, player_id uuid default null)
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
  perform private.assert_writable();
  if not private.feature_enabled('shop') and not private.feature_enabled('memberships') then
    perform private.assert_writable('shop');
  end if;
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
    perform private.assert_writable(private.product_module(prod.category));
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

-- ══ "Membership required for selection" does nothing while memberships are off ═════════════════════
create or replace function private.save_selection_impl(match_id uuid, picks jsonb)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  m public.matches;
  cat text;
  require_mem boolean;
  pk jsonb;
  pid uuid;
  pos int;
  rl text;
  reason text;
  pl public.players;
  seen uuid[] := array[]::uuid[];
  n int := 0;
  r record;
begin
  perform private.begin_rpc('save_selection');
  if uid is null then
    perform private.raise_error('NOT_AUTHENTICATED', 'Sign in required.');
  end if;
  if not (select private.has_capability('coach')) then
    perform private.raise_error('FORBIDDEN', 'Only coaches can save selections.');
  end if;
  perform private.assert_writable();
  select * into m from public.matches x where x.id = save_selection_impl.match_id for update;
  if not found then
    perform private.raise_error('NOT_FOUND', 'Match not found.');
  end if;
  if m.status in ('completed','abandoned','cancelled') then
    perform private.raise_error('MATCH_COMPLETED', 'This match is finished.');
  elsif m.status <> 'upcoming' then
    perform private.raise_error('MATCH_STARTED', 'This match has already started.');
  end if;
  if picks is null or jsonb_typeof(picks) <> 'array' or jsonb_array_length(picks) > 30 then
    perform private.raise_error('INVALID_INPUT', 'picks must be an array of at most 30 entries.');
  end if;
  select c.category into cat from public.competitions c where c.id = m.competition_id;
  select s.require_membership_for_selection and private.feature_enabled('memberships') into require_mem from public.club_settings s limit 1;

  for pk in select * from jsonb_array_elements(picks) loop
    begin
      pid := (pk ->> 'player_id')::uuid;
      pos := (pk ->> 'position')::int;
    exception when others then
      perform private.raise_error('INVALID_INPUT', 'Invalid player_id or position.');
    end;
    rl := coalesce(pk ->> 'role', 'player');
    reason := nullif(btrim(coalesce(pk ->> 'override_reason', '')), '');
    if pid is null or pid = any (seen) or rl not in ('player','reserve','12th_man')
       or (pos is not null and pos not between 1 and 15) then
      perform private.raise_error('INVALID_INPUT', 'Invalid or duplicate pick.');
    end if;
    seen := seen || pid;
    select * into pl from public.players x where x.id = pid;
    if not found or not pl.is_active or pl.archived_at is not null or pl.is_junior <> (cat = 'junior') then
      perform private.raise_error('INVALID_INPUT', 'A picked player is not eligible for this competition.');
    end if;
    if require_mem and reason is null and not private.has_active_membership(pid) then
      perform private.raise_error('MEMBERSHIP_REQUIRED', 'A picked player has no active membership; give an override reason.');
    end if;
    insert into public.selections as s (match_id, player_id, status, position, role, override_reason, selected_by)
    values (m.id, pid, 'selected', pos, rl, reason, uid)
    on conflict on constraint selections_pkey do update
      set position = excluded.position, role = excluded.role, override_reason = excluded.override_reason,
          selected_by = uid,
          -- A coach may re-pick a withdrawn player; they go back to selected and must be announced again.
          status = case when s.status = 'withdrawn' then 'selected' else s.status end,
          announced_at = case when s.status = 'withdrawn' then null else s.announced_at end,
          withdrawn_at = case when s.status = 'withdrawn' then null else s.withdrawn_at end,
          withdrawn_reason = case when s.status = 'withdrawn' then null else s.withdrawn_reason end,
          withdrawal_kind = case when s.status = 'withdrawn' then null else s.withdrawal_kind end,
          withdrawn_by = case when s.status = 'withdrawn' then null else s.withdrawn_by end,
          confirmed_at = case when s.status = 'withdrawn' then null else s.confirmed_at end,
          confirmed_by = case when s.status = 'withdrawn' then null else s.confirmed_by end;
    n := n + 1;
  end loop;

  -- Un-picked rows: never-announced ones disappear; announced ones are marked withdrawn and the player (and
  -- guardians) told. The key carries the announcement's version (announced_at), so each removal of a distinct
  -- announcement notifies once.
  delete from public.selections s
   where s.match_id = m.id and s.announced_at is null and s.player_id <> all (seen);
  for r in
    update public.selections s
       set status = 'withdrawn', withdrawn_at = now(), withdrawn_reason = 'Removed by coach',
           withdrawal_kind = 'coach', withdrawn_by = uid
     where s.match_id = m.id and s.player_id <> all (seen) and s.status in ('selected','confirmed')
    returning s.player_id, s.announced_at
  loop
    perform private.notify_player(r.player_id, 'selection_removed', 'Selection change',
      'You are no longer in the selected team for an upcoming match.',
      jsonb_build_object('match_id', m.id, 'player_id', r.player_id),
      'selection_removed:' || m.id || ':' || r.player_id || ':'
        || (extract(epoch from r.announced_at) * 1000000)::bigint);
  end loop;
  return n;
end;
$$;

-- ══ Reminders and the expiry notice follow memberships ═════════════════════════════════════════════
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
  if not private.feature_enabled('memberships') then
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
        || '). Renew online; the new year starts when the current one ends.',
      jsonb_build_object('membership_id', r.id, 'player_id', r.player_id, 'valid_until', r.valid_until, 'stage', r.stage),
      'membership_expiring:' || r.id || ':' || r.stage);
    n := n + 1;
  end loop;
  return n;
end;
$$;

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
    if private.feature_enabled('memberships') and not private.has_active_membership(r.player_id) then
      perform private.notify_player(r.player_id, 'membership_expired', 'Membership ended',
        'The ' || r.tier || ' membership for '
          || (select p.first_name || ' ' || p.last_name from public.players p where p.id = r.player_id)
          || ' has ended. Renew it online.',
        jsonb_build_object('membership_id', r.id, 'player_id', r.player_id),
        'membership_expired:' || r.id);
    end if;
  end loop;
end;
$$;
