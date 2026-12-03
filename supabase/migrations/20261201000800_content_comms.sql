-- Content & comms: articles, notifications (real private.notify), enquiries, storage buckets, realtime, rate-limit hardening.

-- ══ Articles ═══════════════════════════════════════════════════════════════════════════════════════
-- Status is derived from published_at: null = draft, future = scheduled, past = published.
create table public.articles (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (length(slug) <= 120 and slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text not null check (btrim(title) <> '' and length(title) <= 300),
  excerpt text check (excerpt is null or length(excerpt) <= 1000),
  content_html text not null default '' check (length(content_html) <= 200000),
  category text not null default 'general'
    check (category in ('match_report','club_news','junior_section','announcement','general')),
  cover_image_path text,
  published_at timestamptz,
  author_id uuid default auth.uid() references auth.users (id) on delete set null,
  match_id uuid references public.matches (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index articles_published_idx on public.articles (published_at desc) where published_at is not null;
create index articles_author_idx on public.articles (author_id);
create index articles_match_idx on public.articles (match_id);
create trigger articles_updated_at before update on public.articles
  for each row execute function private.set_updated_at();
alter table public.articles enable row level security;

grant select on public.articles to anon, authenticated;
grant insert (slug, title, excerpt, content_html, category, cover_image_path, published_at, author_id, match_id)
  on public.articles to authenticated;
grant update (slug, title, excerpt, content_html, category, cover_image_path, published_at, match_id)
  on public.articles to authenticated;
grant delete on public.articles to authenticated;
grant select, insert, update, delete on public.articles to service_role;

create policy articles_select_published on public.articles for select to anon, authenticated
  using (published_at is not null and published_at <= now());
create policy articles_select_admin on public.articles for select to authenticated
  using ((select private.has_capability('admin')));
create policy articles_insert on public.articles for insert to authenticated
  with check ((select private.has_capability('admin')) and (select private.club_writable()));
create policy articles_update on public.articles for update to authenticated
  using ((select private.has_capability('admin')) and (select private.club_writable()))
  with check ((select private.has_capability('admin')) and (select private.club_writable()));
create policy articles_delete on public.articles for delete to authenticated
  using ((select private.has_capability('admin')) and (select private.club_writable()));

-- ══ Notifications ══════════════════════════════════════════════════════════════════════════════════
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  type text not null check (btrim(type) <> ''),
  title text not null,
  body text not null default '',
  data jsonb not null default '{}'::jsonb,
  idempotency_key text not null unique,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_created_idx on public.notifications (user_id, created_at desc);
create index notifications_unread_idx on public.notifications (user_id) where read_at is null;
alter table public.notifications enable row level security;

grant select on public.notifications to authenticated;
grant select, insert, update, delete on public.notifications to service_role;
create policy notifications_select_own on public.notifications for select to authenticated
  using (user_id = (select auth.uid()));

-- Real implementation replacing the Task 6 stub (same signature; existing callers unchanged).
create or replace function private.notify(user_id uuid, type text, title text, body text, data jsonb, idempotency_key text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.notifications (user_id, type, title, body, data, idempotency_key)
  select notify.user_id, notify.type, notify.title, coalesce(notify.body, ''), coalesce(notify.data, '{}'::jsonb),
         coalesce(notify.idempotency_key, gen_random_uuid()::text)
   where notify.user_id is not null
  on conflict (idempotency_key) do nothing;
$$;

-- Notify a player's linked user and (for juniors) their guardians; key per recipient = prefix:user_id.
create function private.notify_player(player_id uuid, type text, title text, body text, data jsonb, idempotency_key_prefix text)
returns void
language sql
security definer
set search_path = ''
as $$
  select private.notify(r.u, notify_player.type, notify_player.title, notify_player.body, notify_player.data,
                        notify_player.idempotency_key_prefix || ':' || r.u::text)
    from private.player_recipient_users(notify_player.player_id) r(u);
$$;

create function private.mark_notifications_read_impl(ids uuid[])
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  n int;
begin
  perform private.begin_rpc('mark_notifications_read');
  if uid is null then
    perform private.raise_error('NOT_AUTHENTICATED', 'Sign in required.');
  end if;
  -- Deliberately no assert_writable: allowed while the club is suspended.
  update public.notifications x set read_at = now()
   where x.id = any (coalesce(mark_notifications_read_impl.ids, '{}'::uuid[]))
     and x.user_id = uid and x.read_at is null;
  get diagnostics n = row_count;
  return n;
end;
$$;

create function public.mark_notifications_read(ids uuid[])
returns int language sql security invoker set search_path = ''
as $$ select private.mark_notifications_read_impl(ids); $$;
grant execute on function private.mark_notifications_read_impl(uuid[]) to authenticated;
grant execute on function public.mark_notifications_read(uuid[]) to authenticated;

-- ══ Enquiries ══════════════════════════════════════════════════════════════════════════════════════
create table public.enquiries (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> '' and length(name) <= 200),
  email text not null check (length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone text check (phone is null or length(phone) <= 50),
  subject text not null default '' check (length(subject) <= 200),
  message text not null check (btrim(message) <> '' and length(message) <= 5000),
  status text not null default 'new' check (status in ('new','handled','spam')),
  created_at timestamptz not null default now(),
  handled_by uuid references auth.users (id) on delete set null
);
create index enquiries_handled_by_idx on public.enquiries (handled_by);
create index enquiries_created_idx on public.enquiries (created_at desc);
alter table public.enquiries enable row level security;

grant select on public.enquiries to authenticated;
grant update (status, handled_by) on public.enquiries to authenticated;
grant select, insert, update, delete on public.enquiries to service_role;
create policy enquiries_select_admin on public.enquiries for select to authenticated
  using ((select private.has_capability('admin')));
create policy enquiries_update_admin on public.enquiries for update to authenticated
  using ((select private.has_capability('admin')) and (select private.club_writable()))
  with check ((select private.has_capability('admin')) and (select private.club_writable()));

create function private.force_enquiry_handler()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is not null then
    new.handled_by := auth.uid();
  end if;
  return new;
end;
$$;
create trigger enquiries_handled_by before update on public.enquiries
  for each row execute function private.force_enquiry_handler();

create function private.submit_enquiry_impl(name text, email text, phone text, subject text, message text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  eid uuid;
begin
  perform private.begin_rpc('submit_enquiry');
  -- Rate limit first (validation failures create nothing; a raise rolls the increment back, which is acceptable).
  perform private.check_rate_limit('submit_enquiry', 5, interval '1 hour');
  perform private.assert_writable();
  if name is null or btrim(name) = '' or length(name) > 200 then
    perform private.raise_error('INVALID_INPUT', 'Name is required (max 200 characters).');
  end if;
  if email is null or length(email) > 254 or email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    perform private.raise_error('INVALID_INPUT', 'A valid email address is required.');
  end if;
  if message is null or btrim(message) = '' or length(message) > 5000 then
    perform private.raise_error('INVALID_INPUT', 'Message is required (max 5000 characters).');
  end if;
  if length(coalesce(subject, '')) > 200 or length(coalesce(phone, '')) > 50 then
    perform private.raise_error('INVALID_INPUT', 'Subject or phone is too long.');
  end if;
  insert into public.enquiries (name, email, phone, subject, message)
  values (btrim(name), btrim(email), nullif(btrim(phone), ''), coalesce(btrim(subject), ''), message)
  returning id into eid;
  return eid;
end;
$$;

create function public.submit_enquiry(name text, email text, phone text, subject text, message text)
returns uuid language sql security invoker set search_path = ''
as $$ select private.submit_enquiry_impl(name, email, phone, subject, message); $$;
grant execute on function private.submit_enquiry_impl(text, text, text, text, text) to anon, authenticated;
grant execute on function public.submit_enquiry(text, text, text, text, text) to anon, authenticated;

-- ══ Rate limiting: caller identity, then trusted client-IP precedence + cleanup ═══════════════════
-- A signed-in caller is keyed on its user id ('u:<uid>'), so one account cannot dodge the limit by changing IP
-- and many users behind one NAT / server IP do not share a budget. Anonymous callers are keyed on the client IP:
-- Supabase's edge sets cf-connecting-ip; x-client-ip is only honoured when the edge headers are absent (local dev).
-- P2 contract: call the anon RPCs (create_order guest, get_order_by_token, submit_enquiry) from the browser, not
-- from Next.js server code, or every guest shares the server's IP budget.
create or replace function private.check_rate_limit(bucket text, max_per_window int, win interval)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  headers jsonb;
  ip text;
  k text;
  ws timestamptz;
  c int;
begin
  begin
    headers := nullif(current_setting('request.headers', true), '')::jsonb;
  exception when others then
    headers := null;
  end;
  ip := coalesce('u:' || (select auth.uid())::text,
                 nullif(headers ->> 'cf-connecting-ip', ''), nullif(headers ->> 'x-real-ip', ''),
                 nullif(headers ->> 'x-client-ip', ''), 'global');
  k := bucket || ':' || ip;
  ws := date_bin(win, now(), timestamptz 'epoch');

  delete from private.rate_limits r where r.key = k and r.window_start < ws;

  insert into private.rate_limits as r (key, window_start, count)
  values (k, ws, 1)
  on conflict (key, window_start) do update set count = r.count + 1
  returning r.count into c;

  if c > max_per_window then
    perform private.raise_error('RATE_LIMITED', 'Too many requests, please try again later.');
  end if;
end;
$$;

select cron.schedule('rate-limit-cleanup', '15 * * * *',
  $$select set_config('app.source', 'cron:rate_limit_cleanup', true); delete from private.rate_limits where window_start < now() - interval '1 day';$$);

-- ══ Storage ════════════════════════════════════════════════════════════════════════════════════════
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('club-assets', 'club-assets', true, 2097152, array['image/png','image/jpeg','image/webp','image/svg+xml']),
  ('news-images', 'news-images', true, 5242880, array['image/png','image/jpeg','image/webp']),
  ('product-images', 'product-images', true, 5242880, array['image/png','image/jpeg','image/webp']);

create policy club_media_select on storage.objects for select to anon, authenticated
  using (bucket_id in ('club-assets','news-images','product-images'));
create policy club_media_insert on storage.objects for insert to authenticated
  with check (
    (select private.club_writable())
    and ((bucket_id in ('club-assets','news-images') and (select private.has_capability('admin')))
      or (bucket_id = 'product-images' and (select private.has_capability('shop')))));
create policy club_media_update on storage.objects for update to authenticated
  using (
    (select private.club_writable())
    and ((bucket_id in ('club-assets','news-images') and (select private.has_capability('admin')))
      or (bucket_id = 'product-images' and (select private.has_capability('shop')))))
  with check (
    (select private.club_writable())
    and ((bucket_id in ('club-assets','news-images') and (select private.has_capability('admin')))
      or (bucket_id = 'product-images' and (select private.has_capability('shop')))));
create policy club_media_delete on storage.objects for delete to authenticated
  using (
    (select private.club_writable())
    and ((bucket_id in ('club-assets','news-images') and (select private.has_capability('admin')))
      or (bucket_id = 'product-images' and (select private.has_capability('shop')))));

-- ══ Realtime ═══════════════════════════════════════════════════════════════════════════════════════
alter publication supabase_realtime add table public.ball_events, public.innings, public.matches, public.notifications;
