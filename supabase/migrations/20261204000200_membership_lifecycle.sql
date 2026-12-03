-- P4-4 membership lifecycle: renewal reminders (30 and 7 days before expiry), an expiry notice, and the
-- outstanding-fees report. Renewing is buying the membership again: mark_order_paid already extends from the
-- current expiry, so a renewal paid early loses no days.

-- ══ Renewal reminders ══════════════════════════════════════════════════════════════════════════════
-- Daily. Stage '30' while 8–30 days remain, stage '7' in the last 7 days; one notification per membership, stage
-- and recipient (idempotency key). Skipped once a renewal is ordered (a pending membership for the player).
create function private.send_membership_reminders()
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
select cron.schedule('membership-renewal-reminders', '0 6 * * *',
  $$select set_config('app.source', 'cron:membership_renewal_reminders', true); select private.send_membership_reminders();$$);

-- ══ Expiry (replaces the P1 body; same name and schedule) ═══════════════════════════════════════════
-- Now also tells the player (and guardians) that the membership ended, unless a renewal is already active.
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
    if not private.has_active_membership(r.player_id) then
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

-- ══ Outstanding fees (shop/admin) ══════════════════════════════════════════════════════════════════
-- One row per active, unarchived player whose membership needs attention:
--   unpaid    a membership order awaiting payment
--   none      never had a membership
--   expired   the last membership has ended
--   expiring  active, ends within 30 days, no renewal ordered
create function private.list_outstanding_fees_impl()
returns table (player_id uuid, first_name text, last_name text, is_junior boolean, status text, tier text,
               valid_until timestamptz, order_id uuid, order_reference text, amount_cents int,
               order_created_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.begin_rpc('list_outstanding_fees');
  if (select auth.uid()) is null then
    perform private.raise_error('NOT_AUTHENTICATED', 'Sign in required.');
  end if;
  if not (select private.has_capability('shop')) then
    perform private.raise_error('FORBIDDEN', 'Only shop staff or an admin can see outstanding fees.');
  end if;
  return query
    with last_m as (
      select distinct on (m.player_id) m.player_id, m.status, m.tier, m.valid_until
        from public.memberships m
       where m.status in ('active', 'expired')
       order by m.player_id, m.valid_until desc nulls last
    ),
    pending as (
      select distinct on (m.player_id) m.player_id, m.tier, o.id as order_id, o.reference, o.amount_total_cents,
             o.created_at
        from public.memberships m join public.orders o on o.id = m.order_id
       where m.status = 'pending' and o.status = 'pending_payment'
       order by m.player_id, o.created_at desc
    )
    select p.id, p.first_name, p.last_name, p.is_junior,
           case
             when pe.order_id is not null then 'unpaid'
             when lm.player_id is null then 'none'
             when lm.status = 'expired' or lm.valid_until <= now() then 'expired'
             else 'expiring'
           end,
           coalesce(pe.tier, lm.tier), lm.valid_until, pe.order_id, pe.reference, pe.amount_total_cents, pe.created_at
      from public.players p
      left join last_m lm on lm.player_id = p.id
      left join pending pe on pe.player_id = p.id
     where p.is_active and p.archived_at is null
       and (pe.order_id is not null
            or lm.player_id is null
            or lm.status = 'expired' or lm.valid_until <= now()
            or lm.valid_until <= now() + interval '30 days')
     order by 5, p.last_name, p.first_name;
end;
$$;
create function public.list_outstanding_fees()
returns table (player_id uuid, first_name text, last_name text, is_junior boolean, status text, tier text,
               valid_until timestamptz, order_id uuid, order_reference text, amount_cents int,
               order_created_at timestamptz)
language sql security invoker set search_path = ''
as $$ select * from private.list_outstanding_fees_impl(); $$;

revoke all on function private.send_membership_reminders() from public, anon, authenticated, service_role;
revoke all on function private.expire_memberships() from public, anon, authenticated, service_role;
grant execute on function private.list_outstanding_fees_impl(), public.list_outstanding_fees() to authenticated;
