-- Deferred minors (database side), part 1: club/billing, people and claims, commerce, content, audit attribution,
-- availability reliability. Part 2 (cricket) and part 3 (stats) follow in 000600 / 000700.

-- ══ Club/billing: a malformed feature flag fails closed ═══════════════════════════════════════════
-- features ->> name cast to boolean raised on e.g. {"shop":"maybe"}; now only a JSON boolean true enables a feature.
create or replace function private.feature_enabled(name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select jsonb_typeof(e.features -> name) = 'boolean' and (e.features -> name) = 'true'::jsonb
                     from public.club_entitlements e), false);
$$;

-- ══ People ═════════════════════════════════════════════════════════════════════════════════════════
-- Staff must still be able to edit and archive an existing junior while the juniors feature is off; the feature
-- only gates creating juniors (insert policy) and turning an adult into a junior (trigger below).
alter policy players_update on public.players
  with check (((select private.has_capability('admin')) or (select private.has_capability('coach')))
              and (select private.club_writable()));

create function private.players_juniors_feature_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.is_junior and not old.is_junior and (select auth.uid()) is not null
     and not private.feature_enabled('juniors') then
    perform private.raise_error('FEATURE_DISABLED', 'This feature is not included in the club''s plan.');
  end if;
  return new;
end;
$$;
create trigger players_juniors_feature_guard before update of is_junior on public.players
  for each row execute function private.players_juniors_feature_guard();

-- Empty strings are "no value" for the contact fields (a cleared form input must not fail the phone check).
create or replace function private.validate_player_private()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  junior boolean;
begin
  new.email := nullif(btrim(new.email), '');
  new.phone := nullif(btrim(new.phone), '');
  new.emergency_contact_phone := nullif(btrim(new.emergency_contact_phone), '');
  new.emergency_contact_name := nullif(btrim(new.emergency_contact_name), '');
  if new.email is not null and (length(new.email) > 254 or new.email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then
    perform private.raise_error('INVALID_INPUT', 'Invalid email address.');
  end if;
  if new.phone is not null and new.phone !~ '^[0-9+()./ -]{3,32}$' then
    perform private.raise_error('INVALID_INPUT', 'Invalid phone number.');
  end if;
  if new.emergency_contact_phone is not null and new.emergency_contact_phone !~ '^[0-9+()./ -]{3,32}$' then
    perform private.raise_error('INVALID_INPUT', 'Invalid emergency contact phone number.');
  end if;
  if length(coalesce(new.emergency_contact_name, '')) > 200 or length(coalesce(new.medical_notes, '')) > 4000 then
    perform private.raise_error('INVALID_INPUT', 'Text value too long.');
  end if;
  if new.date_of_birth is not null
     and (tg_op = 'INSERT' or new.date_of_birth is distinct from old.date_of_birth) then
    if new.date_of_birth > current_date then
      perform private.raise_error('INVALID_INPUT', 'Date of birth cannot be in the future.');
    end if;
    select p.is_junior into junior from public.players p where p.id = new.player_id;
    if coalesce(junior, false) and new.date_of_birth <= current_date - interval '18 years'
       and not (private.has_capability('admin') or private.has_capability('coach'))
       and coalesce(current_setting('request.jwt.claims', true), '') <> '' then
      perform private.raise_error('INVALID_INPUT', 'A junior must be under 18.');
    end if;
  end if;
  return new;
end;
$$;

-- give_consent: giving an already-active consent of the same kind and version is a no-op (the existing row stays
-- the evidence). Serialised per (player, kind, version) so two concurrent calls cannot both insert.
create or replace function private.give_consent_impl(player_id uuid, kind text, version text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.begin_rpc('give_consent');
  if (select auth.uid()) is null then
    perform private.raise_error('NOT_AUTHENTICATED', 'Sign in required.');
  end if;
  perform private.assert_writable();
  if kind is null or kind not in ('privacy_notice','guardian_consent','photo','marketing')
     or coalesce(btrim(version), '') = '' then
    perform private.raise_error('INVALID_INPUT', 'Unknown consent kind or missing version.');
  end if;
  if not exists (select 1 from private.actable_player_ids() a(id) where a.id = give_consent_impl.player_id) then
    perform private.raise_error('FORBIDDEN', 'You cannot give consent for this player.');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('give_consent:' || player_id::text || ':' || kind || ':' || version, 0));
  if exists (select 1 from public.consents c
              where c.subject_player_id = give_consent_impl.player_id and c.kind = give_consent_impl.kind
                and c.version = give_consent_impl.version and c.withdrawn_at is null) then
    return;
  end if;
  insert into public.consents (subject_player_id, given_by_user_id, kind, version)
  values (player_id, (select auth.uid()), kind, version);
end;
$$;

-- submit_claim: permission checks (guardian, junior invite) come BEFORE the "already linked" check, so a caller
-- who may not claim a junior cannot learn from CLAIM_EXISTS whether that junior is linked.
create or replace function private.submit_claim_impl(player_id uuid, note text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  em text := lower(coalesce((select auth.email()), ''));
  p public.players;
  cid uuid;
begin
  perform private.begin_rpc('submit_claim');
  if uid is null then
    perform private.raise_error('NOT_AUTHENTICATED', 'Sign in required.');
  end if;
  perform private.assert_writable();
  if length(coalesce(note, '')) > 500 then
    perform private.raise_error('INVALID_INPUT', 'Note too long.');
  end if;
  select * into p from public.players x
   where x.id = submit_claim_impl.player_id and x.archived_at is null;
  if not found then
    perform private.raise_error('NOT_FOUND', 'Player not found.');
  end if;
  if exists (select 1 from public.player_guardians g where g.player_id = p.id and g.guardian_user_id = uid) then
    perform private.raise_error('FORBIDDEN', 'Guardians cannot claim their own dependant.');
  end if;
  if p.is_junior and not exists (
    select 1 from public.player_claim_invites i where i.player_id = p.id and i.invitee_email = em) then
    perform private.raise_error('FORBIDDEN', 'Juniors can only be claimed by the person their guardian invited.');
  end if;
  if p.user_id is not null or exists (select 1 from public.players x where x.user_id = uid) then
    perform private.raise_error('CLAIM_EXISTS', 'This player or account is already linked.');
  end if;
  if exists (select 1 from public.player_claims c
              where c.status = 'pending' and (c.player_id = p.id or c.user_id = uid)) then
    perform private.raise_error('CLAIM_EXISTS', 'This player or account already has a pending claim.');
  end if;
  begin
    insert into public.player_claims (player_id, user_id, claimant_email, status, note)
    values (p.id, uid, em, 'pending', nullif(btrim(note), ''))
    returning id into cid;
  exception when unique_violation then
    perform private.raise_error('CLAIM_EXISTS', 'This player or account already has a pending claim.');
  end;
  return cid;
end;
$$;

-- review_claim: approving a claim for a player archived since the claim was made is refused (the admin rejects it).
-- (Other pending claims for the same player or claimant cannot exist: partial unique indexes allow one pending
-- claim per player and one per user.)
create or replace function private.review_claim_impl(claim_id uuid, approve boolean, note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  c public.player_claims;
  p public.players;
begin
  perform private.begin_rpc('review_claim');
  if uid is null then
    perform private.raise_error('NOT_AUTHENTICATED', 'Sign in required.');
  end if;
  if not private.has_capability('admin') then
    perform private.raise_error('FORBIDDEN', 'Admin only.');
  end if;
  perform private.assert_writable();
  if approve is null or length(coalesce(note, '')) > 500 then
    perform private.raise_error('INVALID_INPUT', 'approve is required and note must be at most 500 characters.');
  end if;
  select * into c from public.player_claims x where x.id = review_claim_impl.claim_id for update;
  if not found then
    perform private.raise_error('NOT_FOUND', 'Claim not found.');
  end if;
  if c.status <> 'pending' then
    perform private.raise_error('INVALID_TRANSITION', 'Claim is not pending.');
  end if;
  if approve then
    select * into p from public.players x where x.id = c.player_id for update;
    if p.archived_at is not null then
      perform private.raise_error('NOT_FOUND', 'This player is archived; reject the claim instead.');
    end if;
    if p.user_id is not null or exists (select 1 from public.players x where x.user_id = c.user_id) then
      perform private.raise_error('CLAIM_EXISTS', 'Player or claimant is already linked.');
    end if;
    update public.players set user_id = c.user_id where id = c.player_id;
    delete from public.player_claim_invites where player_id = c.player_id;
  end if;
  update public.player_claims
     set status = case when approve then 'approved' else 'rejected' end,
         reviewed_by = uid, reviewed_at = now(), note = coalesce(nullif(btrim(review_claim_impl.note), ''), player_claims.note)
   where id = c.id;
  perform private.notify(c.user_id, 'claim_reviewed',
    case when approve then 'Profile claim approved' else 'Profile claim rejected' end,
    case when approve then 'Your profile claim was approved.' else 'Your profile claim was not approved.' end,
    jsonb_build_object('claim_id', c.id, 'player_id', c.player_id, 'approved', approve),
    'claim_reviewed:' || c.id::text);
end;
$$;

-- ══ Availability: reliability includes players who never responded ═════════════════════════════════
-- One row per (player, season that has availability windows) for every active, unarchived player the caller may
-- read (coach/admin: all; guardians: self and dependants), so a player with no responses shows zero windows and a
-- NULL rate instead of being absent. Players with responses keep their rows even if since archived.
create or replace view public.player_reliability with (security_invoker = true) as
with window_totals as (
  select pa.player_id, aw.season_id,
         count(*) as total_windows,
         count(*) filter (where pa.status = 'available') as available_count,
         count(*) filter (where pa.status = 'unavailable') as unavailable_count,
         count(*) filter (where pa.status = 'tentative') as tentative_count
    from public.player_availability pa
    join public.availability_windows aw on aw.id = pa.window_id
   group by pa.player_id, aw.season_id
),
selection_totals as (
  select s.player_id, m.season_id,
         count(*) as times_selected,
         count(*) filter (where s.status = 'withdrawn') as times_withdrawn,
         count(*) filter (where s.status = 'did_not_play') as times_did_not_play
    from public.selections s
    join public.matches m on m.id = s.match_id
   where s.announced_at is not null
     and s.withdrawal_kind is distinct from 'coach'
     and not (s.status = 'did_not_play' and s.confirmed_at is null)
   group by s.player_id, m.season_id
),
pairs as (
  select wt.player_id, wt.season_id from window_totals wt
  union
  select p.id, aw.season_id
    from public.players p
   cross join (select distinct w.season_id from public.availability_windows w) aw
   where p.archived_at is null and p.is_active
     and ((select private.has_capability('coach')) or (select private.has_capability('admin'))
          or p.id in (select private.guardian_player_ids()))
)
select p.id as player_id,
       p.first_name || ' ' || p.last_name as player_name,
       t.season_id,
       coalesce(w.total_windows, 0) as total_windows,
       coalesce(w.available_count, 0) as available_count,
       coalesce(w.unavailable_count, 0) as unavailable_count,
       coalesce(w.tentative_count, 0) as tentative_count,
       round(w.available_count::numeric / nullif(w.total_windows, 0) * 100, 1) as availability_rate,
       coalesce(st.times_selected, 0) as times_selected,
       coalesce(st.times_withdrawn, 0) as times_withdrawn,
       coalesce(st.times_did_not_play, 0) as times_did_not_play,
       round((coalesce(st.times_selected, 0) - coalesce(st.times_withdrawn, 0) - coalesce(st.times_did_not_play, 0))::numeric
             / nullif(coalesce(st.times_selected, 0), 0) * 100, 1) as commitment_rate
  from pairs t
  join public.players p on p.id = t.player_id
  left join window_totals w on w.player_id = t.player_id and w.season_id = t.season_id
  left join selection_totals st on st.player_id = t.player_id and st.season_id = t.season_id;
comment on view public.player_reliability is
  'Per player per season. availability_rate = available / responded windows (NULL with no responses; coaches, admins and guardians also see zero-response rows for active players in seasons that have windows). commitment_rate = (times_selected - times_withdrawn - times_did_not_play) / times_selected, over announced selections; coach removals (withdrawal_kind = coach) are excluded entirely, and did_not_play counts only if the player had confirmed.';

-- ══ Commerce ═══════════════════════════════════════════════════════════════════════════════════════
-- A NULL inside products.sizes made "size <> all(sizes)" evaluate to NULL and let any size through.
update public.products set sizes = array_remove(sizes, null) where array_position(sizes, null) is not null;
alter table public.products add constraint products_sizes_no_nulls
  check (sizes is null or array_position(sizes, null) is null);

-- Membership lines keep the tier they were bought at (the product's tier can change later).
alter table public.order_items add column membership_tier text;
create function private.order_items_set_membership_tier()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.membership_tier := (select p.membership_tier from public.products p
                           where p.id = new.product_id and p.category = 'membership');
  return new;
end;
$$;
create trigger order_items_membership_tier before insert on public.order_items
  for each row execute function private.order_items_set_membership_tier();
update public.order_items i set membership_tier = p.membership_tier
  from public.products p where p.id = i.product_id and p.category = 'membership';

grant select (updated_at) on public.orders to authenticated;

-- The lifecycle RPCs (mark paid, fulfil, cancel, refund) need the shop feature like every other shop write.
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
  perform private.assert_writable('shop');
  select * into o from public.orders x where x.id = lock_order_for.order_id for update;
  if not found then
    perform private.raise_error('NOT_FOUND', 'Order not found.');
  end if;
  return o;
end;
$$;

-- A guardian reads orders of dependants they can still act for (own orders are covered by user_id); once a
-- dependant claims their own login, their orders are theirs alone.
alter policy orders_select on public.orders
  using (user_id = (select auth.uid())
         or player_id in (select private.actable_player_ids())
         or (select private.has_capability('shop')));

-- ══ Content ════════════════════════════════════════════════════════════════════════════════════════
-- Author is the signed-in inserter (an admin cannot attribute an article to someone else); the cover is null, a
-- storage path, or a public URL in the news-images bucket (no arbitrary external or javascript: URLs).
create function private.articles_enforce_author_cover()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' and (select auth.uid()) is not null then
    new.author_id := (select auth.uid());
  end if;
  if tg_op = 'INSERT' or new.cover_image_path is distinct from old.cover_image_path then
    new.cover_image_path := nullif(btrim(new.cover_image_path), '');
    if new.cover_image_path is not null
       and not (new.cover_image_path ~ '^https?://[^/?#\s]+/storage/v1/object/public/news-images/[^?#\s]+$'
                or (new.cover_image_path ~ '^[A-Za-z0-9._/-]+$' and new.cover_image_path !~ '(^/|\.\.)')) then
      perform private.raise_error('INVALID_INPUT', 'The cover image must be uploaded to the news images bucket.');
    end if;
  end if;
  return new;
end;
$$;
create trigger articles_author_cover before insert or update on public.articles
  for each row execute function private.articles_enforce_author_cover();

-- ══ Audit: direct REST writes name their role instead of 'unknown' ═════════════════════════════════
create or replace function audit.write(table_name text, record_id text, action text, old_values jsonb, new_values jsonb,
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
    -- 'rpc:<name>' / 'cron:<job>' / 'script:<name>' when the caller set app.source; else a PostgREST request
    -- (direct table write) is attributed to its JWT role; else unknown (a bare database connection).
    coalesce(nullif(current_setting('app.source', true), ''), 'rest:' || jwt_role, 'unknown'),
    case when hdr is not null and pg_input_is_valid(hdr, 'jsonb') then left(hdr::jsonb ->> 'x-request-id', 128) end,
    write.table_name, write.record_id, write.action, write.old_values, write.new_values, write.changed_fields);
end;
$$;
