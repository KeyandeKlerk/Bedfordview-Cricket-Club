-- Article cover alt text and SEO meta description. SELECT is table-wide (anon reads published rows via RLS);
-- only the insert/update column grants need extending.
alter table public.articles
  add column cover_image_alt text check (cover_image_alt is null or length(cover_image_alt) <= 300),
  add column meta_description text check (meta_description is null or length(meta_description) <= 300);

grant insert (cover_image_alt, meta_description) on public.articles to authenticated;
grant update (cover_image_alt, meta_description) on public.articles to authenticated;
