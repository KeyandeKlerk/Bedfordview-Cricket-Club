-- Competitions are the club's leagues and cups: set up once by an admin (like seasons and opponents), rarely
-- changed. Coaches keep reading them and creating fixtures in them, but no longer create, edit or delete them.

drop policy competitions_insert on public.competitions;
drop policy competitions_update on public.competitions;
drop policy competitions_delete on public.competitions;

create policy competitions_insert on public.competitions for insert to authenticated
  with check ((select private.has_capability('admin')) and (select private.club_writable()));
create policy competitions_update on public.competitions for update to authenticated
  using ((select private.has_capability('admin')) and (select private.club_writable()))
  with check ((select private.has_capability('admin')) and (select private.club_writable()));
create policy competitions_delete on public.competitions for delete to authenticated
  using ((select private.has_capability('admin')) and (select private.club_writable()));
