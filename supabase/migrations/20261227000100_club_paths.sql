-- Redesign §4.2: membership and the shop move under /club (/club/membership, /club/shop) and membership is no
-- longer part of the shop. The links built here change with them; the screens' copy is lib/notifications.ts
-- (change both). Notifications store no link (it is computed from type and data), so old ones follow at once;
-- emails already sent keep the old address, which is no longer served.

-- private.notification_path: as in 20261205000400_age_groups_safeguarding.sql, with the new paths.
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
    when type like 'order\_%' then '/club/shop/order/' || nullif(data ->> 'order_id', '')
    when type like 'membership%' then '/club/membership' || coalesce('?for=' || nullif(data ->> 'player_id', ''), '')
    when type = 'claim_reviewed' then '/dashboard'
    when type = 'safeguarding_admin' then '/admin/safeguarding'
    when type = 'safeguarding_expiring' then '/dashboard/safeguarding'
  end, '/notifications');
$$;

-- private.email_order_confirmation: as in 20261204000100_email_outbox.sql, with the new paths.
create or replace function private.email_order_confirmation(order_id uuid, guest_token text)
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
    when is_membership then cfg.site_url || '/club/membership/order/' || o.id
    else cfg.site_url || '/club/shop/order/' || o.id end;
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

-- private.email_order_receipt: as in 20261205000100_payments.sql, with the new paths.
create or replace function private.email_order_receipt(order_id uuid)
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
    when is_membership then cfg.site_url || '/club/membership/order/' || o.id
    else cfg.site_url || '/club/shop/order/' || o.id end;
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
