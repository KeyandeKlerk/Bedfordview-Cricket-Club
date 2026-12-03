-- Restore (P3-8), before history.sql: the Supabase CLI's migration-history tables. A fresh project only gets them on
-- its first `supabase db push`; restoring the history keeps later pushes from re-running every migration.
create schema if not exists supabase_migrations;
create table if not exists supabase_migrations.schema_migrations (version text primary key, statements text[], name text);
create table if not exists supabase_migrations.seed_files (path text primary key, hash text not null);
