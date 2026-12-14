-- P4-8: the club gallery. Albums hold photos; photos are tagged with the players in them. A photo is shown publicly only
-- when its album and the photo are published AND every tagged player has a current photo consent (for a junior: given by
-- a guardian). That rule lives in ONE place, private.gallery_photo_visible(), and is used by the table policies, the
-- people view and the storage policy, so an unpublished or consent-blocked photo cannot be read anonymously by any route.
--
-- Files live in the PRIVATE `gallery` bucket as <album_id>/<photo_id>.jpg (full size) and <album_id>/<photo_id>-thumb.jpg.
-- A private bucket has no public URL: the app serves images through /gallery/img/..., which reads the object with the
-- visitor's own session, so the storage policy below decides at fetch time. Withdrawing a consent therefore blocks the
-- very next request (no signed URL or CDN copy outlives it).

-- ══ Tables ═════════════════════════════════════════════════════════════════════════════════════════
create table public.gallery_albums (
  id uuid primary key default gen_random_uuid(),
  title text not null check (btrim(title) <> '' and length(title) <= 120),
  description text check (length(description) <= 1000),
  event_date date not null default current_date,
  match_id uuid references public.matches(id) on delete set null,
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index gallery_albums_match_idx on public.gallery_albums (match_id);
create index gallery_albums_date_idx on public.gallery_albums (event_date desc);
create trigger gallery_albums_set_updated_at before update on public.gallery_albums
  for each row execute function private.set_updated_at();
alter table public.gallery_albums enable row level security;

create table public.gallery_photos (
  id uuid primary key default gen_random_uuid(),
  album_id uuid not null references public.gallery_albums(id) on delete cascade,
  alt_text text not null check (btrim(alt_text) <> '' and length(alt_text) <= 300),
  caption text check (length(caption) <= 300),
  sort_order int not null default 0,
  is_published boolean not null default false,
  width int not null check (width between 1 and 10000),
  height int not null check (height between 1 and 10000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index gallery_photos_album_idx on public.gallery_photos (album_id, sort_order);
create trigger gallery_photos_set_updated_at before update on public.gallery_photos
  for each row execute function private.set_updated_at();
alter table public.gallery_photos enable row level security;

create table public.gallery_photo_players (
  photo_id uuid not null references public.gallery_photos(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  primary key (photo_id, player_id)
);
create index gallery_photo_players_player_idx on public.gallery_photo_players (player_id);
alter table public.gallery_photo_players enable row level security;

-- ══ The visibility rule ════════════════════════════════════════════════════════════════════════════
-- A player may appear publicly when: not archived (erased / removed), not a junior the club hides entirely, and their
-- LATEST photo consent is not withdrawn (a junior's must have been given by one of their guardians: a minor cannot
-- consent for themselves).
create function private.gallery_player_cleared(pid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.players p
     where p.id = pid
       and p.archived_at is null
       and not (p.is_junior and coalesce((select s.junior_display from public.club_settings s limit 1), 'first_name_initial') = 'hidden')
       and exists (
         select 1 from public.consents c
          where c.subject_player_id = p.id and c.kind = 'photo' and c.withdrawn_at is null
            and c.given_at = (select max(c2.given_at) from public.consents c2
                               where c2.subject_player_id = p.id and c2.kind = 'photo')
            and (not p.is_junior
                 or exists (select 1 from public.player_guardians g
                             where g.player_id = p.id and g.guardian_user_id = c.given_by_user_id))));
$$;

create function private.gallery_photo_visible(pid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.gallery_photos p join public.gallery_albums a on a.id = p.album_id
                  where p.id = pid and p.is_published and a.is_published)
     and not exists (select 1 from public.gallery_photo_players t
                      where t.photo_id = pid and not private.gallery_player_cleared(t.player_id));
$$;

-- Storage object name -> photo id (null for anything that is not <album>/<photo>[-thumb].jpg).
create function private.gallery_object_photo_id(object_name text)
returns uuid
language sql
immutable
set search_path = ''
as $$
  select nullif(substring(object_name from '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(-thumb)?\.jpg$'), '')::uuid;
$$;

create function private.gallery_object_visible(object_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(private.gallery_photo_visible(private.gallery_object_photo_id(object_name)), false);
$$;

grant execute on function private.gallery_photo_visible(uuid), private.gallery_object_visible(text) to anon, authenticated;
grant execute on function private.gallery_object_photo_id(text) to authenticated;

-- ══ Reads ══════════════════════════════════════════════════════════════════════════════════════════
grant select on public.gallery_albums, public.gallery_photos to anon, authenticated;
grant select on public.gallery_photo_players to authenticated;
grant select, insert, update, delete on public.gallery_albums, public.gallery_photos, public.gallery_photo_players to service_role;

create policy gallery_albums_select on public.gallery_albums for select to anon, authenticated
  using (is_published or (select private.has_capability('coach')));
create policy gallery_photos_select on public.gallery_photos for select to anon, authenticated
  using ((select private.gallery_photo_visible(id)) or (select private.has_capability('coach')));
-- Who is tagged where is staff-only; visitors get display names through public_gallery_people.
create policy gallery_photo_players_select on public.gallery_photo_players for select to authenticated
  using ((select private.has_capability('coach')));

-- Tagged names of VISIBLE photos only, with the club's junior display rule applied.
create function private.public_gallery_people_rows()
returns table (photo_id uuid, album_id uuid, display_name text)
language sql
stable
security definer
set search_path = ''
as $$
  with s as (select junior_display from public.club_settings limit 1)
  select t.photo_id, ph.album_id,
         case when p.is_junior and (select junior_display from s) = 'first_name_initial'
                then p.first_name || ' ' || left(p.last_name, 1) || '.'
              else p.first_name || ' ' || p.last_name end
    from public.gallery_photo_players t
    join public.gallery_photos ph on ph.id = t.photo_id
    join public.players p on p.id = t.player_id
   where private.gallery_photo_visible(t.photo_id)
     and not (p.is_junior and (select junior_display from s) = 'hidden');
$$;
grant execute on function private.public_gallery_people_rows() to anon, authenticated;

create view public.public_gallery_people with (security_invoker = true) as
  select photo_id, album_id, display_name from private.public_gallery_people_rows();
grant select on public.public_gallery_people to anon, authenticated, service_role;

-- The public gallery's photo list. Staff read drafts and blocked photos through the table (for the admin page), so
-- the public pages read this view instead, which applies the visibility rule for everyone.
create view public.public_gallery_photos with (security_invoker = true) as
  select p.id, p.album_id, p.alt_text, p.caption, p.sort_order, p.width, p.height, p.created_at
    from public.gallery_photos p
   where private.gallery_photo_visible(p.id);
grant select on public.public_gallery_photos to anon, authenticated, service_role;

-- Staff: is each tagged player cleared to appear publicly? (explains why a published photo is still hidden)
create view public.gallery_tag_status with (security_invoker = true) as
  select t.photo_id, ph.album_id, t.player_id, private.gallery_player_cleared(t.player_id) as is_cleared
    from public.gallery_photo_players t
    join public.gallery_photos ph on ph.id = t.photo_id;
grant select on public.gallery_tag_status to authenticated, service_role;
grant execute on function private.gallery_player_cleared(uuid) to authenticated;

-- ══ Storage: private bucket ════════════════════════════════════════════════════════════════════════
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('gallery', 'gallery', false, 4194304, array['image/jpeg']);

-- Anyone may read an object of a published, fully consented photo; staff may read everything (drafts, previews).
create policy gallery_select on storage.objects for select to anon, authenticated
  using (bucket_id = 'gallery'
         and ((select private.gallery_object_visible(name)) or (select private.has_capability('coach'))));
create policy gallery_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'gallery' and private.gallery_object_photo_id(name) is not null
              and (select private.club_writable()) and (select private.has_capability('coach')));
create policy gallery_update on storage.objects for update to authenticated
  using (bucket_id = 'gallery' and (select private.club_writable()) and (select private.has_capability('coach')))
  with check (bucket_id = 'gallery' and private.gallery_object_photo_id(name) is not null
              and (select private.club_writable()) and (select private.has_capability('coach')));
create policy gallery_delete on storage.objects for delete to authenticated
  using (bucket_id = 'gallery' and (select private.club_writable()) and (select private.has_capability('coach')));

-- ══ Writes (coach or admin; blocked while the club is suspended) ═══════════════════════════════════
create function private.gallery_guard()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    perform private.raise_error('NOT_AUTHENTICATED', 'Sign in required.');
  end if;
  perform private.assert_writable();
  if not private.has_capability('coach') then
    perform private.raise_error('FORBIDDEN', 'Only a coach or admin can manage the gallery.');
  end if;
end;
$$;

create function private.save_gallery_album_impl(album_id uuid, title text, description text, event_date date,
                                                match_id uuid, is_published boolean)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  aid uuid := save_gallery_album_impl.album_id;
begin
  perform private.begin_rpc('save_gallery_album');
  perform private.gallery_guard();
  if btrim(coalesce(title, '')) = '' or length(title) > 120 or length(coalesce(description, '')) > 1000 then
    perform private.raise_error('INVALID_INPUT', 'An album needs a title of up to 120 characters.');
  end if;
  if match_id is not null and not exists (select 1 from public.matches m where m.id = save_gallery_album_impl.match_id) then
    perform private.raise_error('INVALID_INPUT', 'That match does not exist.');
  end if;
  if aid is null then
    insert into public.gallery_albums (title, description, event_date, match_id, is_published)
    values (btrim(title), nullif(btrim(coalesce(description, '')), ''), coalesce(event_date, current_date), match_id,
            coalesce(is_published, false))
    returning gallery_albums.id into aid;
  else
    update public.gallery_albums a
       set title = btrim(save_gallery_album_impl.title),
           description = nullif(btrim(coalesce(save_gallery_album_impl.description, '')), ''),
           event_date = coalesce(save_gallery_album_impl.event_date, a.event_date),
           match_id = save_gallery_album_impl.match_id,
           is_published = coalesce(save_gallery_album_impl.is_published, a.is_published)
     where a.id = aid;
    if not found then
      perform private.raise_error('NOT_FOUND', 'Album not found.');
    end if;
  end if;
  return aid;
end;
$$;

-- The caller removes the album's files from the bucket afterwards (storage rows cannot be deleted from SQL).
create function private.delete_gallery_album_impl(album_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.begin_rpc('delete_gallery_album');
  perform private.gallery_guard();
  delete from public.gallery_albums a where a.id = delete_gallery_album_impl.album_id;
  if not found then
    perform private.raise_error('NOT_FOUND', 'Album not found.');
  end if;
end;
$$;

-- Registers a photo whose two files the client has already uploaded; the files must exist. Starts as a draft.
create function private.add_gallery_photo_impl(photo_id uuid, album_id uuid, alt_text text, caption text, width int, height int)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  base text := add_gallery_photo_impl.album_id::text || '/' || add_gallery_photo_impl.photo_id::text;
begin
  perform private.begin_rpc('add_gallery_photo');
  perform private.gallery_guard();
  if photo_id is null or btrim(coalesce(alt_text, '')) = '' or length(alt_text) > 300 or length(coalesce(caption, '')) > 300
     or width is null or height is null or width not between 1 and 10000 or height not between 1 and 10000 then
    perform private.raise_error('INVALID_INPUT', 'A photo needs a description (alt text) and its size.');
  end if;
  if not exists (select 1 from public.gallery_albums a where a.id = add_gallery_photo_impl.album_id) then
    perform private.raise_error('NOT_FOUND', 'Album not found.');
  end if;
  if (select count(*) from storage.objects o
       where o.bucket_id = 'gallery' and o.name in (base || '.jpg', base || '-thumb.jpg')) <> 2 then
    perform private.raise_error('INVALID_INPUT', 'The photo files were not uploaded.');
  end if;
  insert into public.gallery_photos (id, album_id, alt_text, caption, sort_order, width, height)
  values (photo_id, album_id, btrim(alt_text), nullif(btrim(coalesce(caption, '')), ''),
          coalesce((select max(p.sort_order) + 1 from public.gallery_photos p where p.album_id = add_gallery_photo_impl.album_id), 0),
          width, height);
  return photo_id;
end;
$$;

-- Alt text, caption and the full list of tagged players (replaces the previous tags).
create function private.update_gallery_photo_impl(photo_id uuid, alt_text text, caption text, player_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  ids uuid[] := coalesce((select array_agg(distinct x) from unnest(update_gallery_photo_impl.player_ids) x), '{}');
begin
  perform private.begin_rpc('update_gallery_photo');
  perform private.gallery_guard();
  if btrim(coalesce(alt_text, '')) = '' or length(alt_text) > 300 or length(coalesce(caption, '')) > 300 or cardinality(ids) > 40
     or (select count(*) from public.players p where p.id = any (ids)) <> cardinality(ids) then
    perform private.raise_error('INVALID_INPUT', 'Check the description, caption and tagged players.');
  end if;
  update public.gallery_photos p
     set alt_text = btrim(update_gallery_photo_impl.alt_text),
         caption = nullif(btrim(coalesce(update_gallery_photo_impl.caption, '')), '')
   where p.id = update_gallery_photo_impl.photo_id;
  if not found then
    perform private.raise_error('NOT_FOUND', 'Photo not found.');
  end if;
  delete from public.gallery_photo_players t where t.photo_id = update_gallery_photo_impl.photo_id and t.player_id <> all (ids);
  insert into public.gallery_photo_players (photo_id, player_id)
  select update_gallery_photo_impl.photo_id, x from unnest(ids) x
  on conflict do nothing;
end;
$$;

create function private.set_gallery_photos_published_impl(photo_ids uuid[], published boolean)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  n int;
begin
  perform private.begin_rpc('set_gallery_photos_published');
  perform private.gallery_guard();
  if photo_ids is null or published is null or cardinality(photo_ids) > 500 then
    perform private.raise_error('INVALID_INPUT', 'Choose up to 500 photos.');
  end if;
  update public.gallery_photos p set is_published = set_gallery_photos_published_impl.published
   where p.id = any (photo_ids) and p.is_published is distinct from set_gallery_photos_published_impl.published;
  get diagnostics n = row_count;
  return n;
end;
$$;

create function private.reorder_gallery_photos_impl(album_id uuid, photo_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.begin_rpc('reorder_gallery_photos');
  perform private.gallery_guard();
  if photo_ids is null or (select count(*) from public.gallery_photos p
       where p.album_id = reorder_gallery_photos_impl.album_id and p.id = any (photo_ids)) <> cardinality(photo_ids) then
    perform private.raise_error('INVALID_INPUT', 'Those photos are not all in this album.');
  end if;
  update public.gallery_photos p set sort_order = o.n - 1
    from unnest(photo_ids) with ordinality o(id, n)
   where p.id = o.id and p.sort_order <> o.n - 1;
end;
$$;

-- The caller removes the photo's two files from the bucket afterwards.
create function private.delete_gallery_photo_impl(photo_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.begin_rpc('delete_gallery_photo');
  perform private.gallery_guard();
  delete from public.gallery_photos p where p.id = delete_gallery_photo_impl.photo_id;
  if not found then
    perform private.raise_error('NOT_FOUND', 'Photo not found.');
  end if;
end;
$$;

create function public.save_gallery_album(album_id uuid, title text, description text, event_date date, match_id uuid, is_published boolean)
returns uuid language sql security invoker set search_path = ''
as $$ select private.save_gallery_album_impl(album_id, title, description, event_date, match_id, is_published); $$;
create function public.delete_gallery_album(album_id uuid)
returns void language sql security invoker set search_path = ''
as $$ select private.delete_gallery_album_impl(album_id); $$;
create function public.add_gallery_photo(photo_id uuid, album_id uuid, alt_text text, caption text, width int, height int)
returns uuid language sql security invoker set search_path = ''
as $$ select private.add_gallery_photo_impl(photo_id, album_id, alt_text, caption, width, height); $$;
create function public.update_gallery_photo(photo_id uuid, alt_text text, caption text, player_ids uuid[])
returns void language sql security invoker set search_path = ''
as $$ select private.update_gallery_photo_impl(photo_id, alt_text, caption, player_ids); $$;
create function public.set_gallery_photos_published(photo_ids uuid[], published boolean)
returns int language sql security invoker set search_path = ''
as $$ select private.set_gallery_photos_published_impl(photo_ids, published); $$;
create function public.reorder_gallery_photos(album_id uuid, photo_ids uuid[])
returns void language sql security invoker set search_path = ''
as $$ select private.reorder_gallery_photos_impl(album_id, photo_ids); $$;
create function public.delete_gallery_photo(photo_id uuid)
returns void language sql security invoker set search_path = ''
as $$ select private.delete_gallery_photo_impl(photo_id); $$;

grant execute on function private.gallery_guard(),
  private.save_gallery_album_impl(uuid, text, text, date, uuid, boolean), private.delete_gallery_album_impl(uuid),
  private.add_gallery_photo_impl(uuid, uuid, text, text, int, int), private.update_gallery_photo_impl(uuid, text, text, uuid[]),
  private.set_gallery_photos_published_impl(uuid[], boolean), private.reorder_gallery_photos_impl(uuid, uuid[]),
  private.delete_gallery_photo_impl(uuid),
  public.save_gallery_album(uuid, text, text, date, uuid, boolean), public.delete_gallery_album(uuid),
  public.add_gallery_photo(uuid, uuid, text, text, int, int), public.update_gallery_photo(uuid, text, text, uuid[]),
  public.set_gallery_photos_published(uuid[], boolean), public.reorder_gallery_photos(uuid, uuid[]),
  public.delete_gallery_photo(uuid) to authenticated;

-- ══ POPIA: export and erasure include the tags ═════════════════════════════════════════════════════
create or replace function private.export_my_data_impl()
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
                                where n.user_id = uid), '[]'),
    'photo_tags', coalesce((select jsonb_agg(jsonb_build_object('player_id', t.player_id, 'photo_id', t.photo_id,
                                                                 'album', a.title, 'album_date', a.event_date,
                                                                 'caption', ph.caption, 'published', ph.is_published and a.is_published)
                                             order by a.event_date, ph.sort_order)
                              from public.gallery_photo_players t
                              join public.gallery_photos ph on ph.id = t.photo_id
                              join public.gallery_albums a on a.id = ph.album_id
                             where t.player_id = any (pids)), '[]')
  );
end;
$$;

create or replace function private.prepare_my_erasure_impl()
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
    -- Gallery: photos of this person come down (staff re-review them) and the tags are removed.
    update public.gallery_photos g set is_published = false
     where g.is_published and g.id in (select t.photo_id from public.gallery_photo_players t where t.player_id = pid);
    delete from public.gallery_photo_players t where t.player_id = pid;
  end if;
  update public.consents c set withdrawn_at = now() where c.given_by_user_id = uid and c.withdrawn_at is null;
  return jsonb_build_object('user_id', uid, 'player_id', pid, 'email', em);
end;
$$;
