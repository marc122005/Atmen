-- One-time setup of a database, run as the `postgres` user. Safe to run again.
--   Local:    pnpm db:setup
--   Supabase: paste into the SQL Editor, then set a strong password yourself and keep it out of git:
--               alter user prisma with password '...';
--             Also turn the Data API off: Project Settings > Data API.
--
-- The app and its migrations connect as `prisma`, never as `postgres` (docs/decisions.md #14).
-- Based on https://supabase.com/docs/guides/database/prisma

do $$
begin
  if not exists (select from pg_roles where rolname = 'prisma') then
    -- No password yet, so nobody can log in as this user until one is set.
    create role prisma login;
  end if;
end $$;

-- Migrations are only written locally (DATA-09), so this user never needs to create databases.
alter role prisma nocreatedb;

-- The app reads its own tables although they have row level security and no policies.
alter role prisma bypassrls;

-- Lets the Supabase dashboard (which connects as postgres) show tables owned by prisma.
grant prisma to postgres;
grant usage, create on schema public to prisma;

-- Extensions live outside `public`, so they are never exposed with our tables.
create schema if not exists extensions;
grant usage on schema extensions to prisma;
create extension if not exists vector with schema extensions;
create extension if not exists btree_gist with schema extensions;

-- Supabase gives its public API roles access to every new table. Nothing here uses that API, so take it back.
do $$
declare
  api_role text;
begin
  for api_role in
    select rolname from pg_roles where rolname in ('anon', 'authenticated', 'service_role')
  loop
    execute format('revoke all on all tables in schema public from %I', api_role);
    execute format('revoke all on all sequences in schema public from %I', api_role);
    execute format('revoke all on all routines in schema public from %I', api_role);
    execute format('alter default privileges in schema public revoke all on tables from %I', api_role);
    execute format('alter default privileges in schema public revoke all on sequences from %I', api_role);
    execute format('alter default privileges in schema public revoke all on routines from %I', api_role);
  end loop;
end $$;
