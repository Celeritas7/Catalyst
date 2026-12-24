-- Catalyst Phase 8A check. Read-only: run in the Supabase SQL editor after
-- sql/catalyst-notebook.sql. Every row should say ok = true.
-- Shows only structure and counts, never notebook text.
select 'table exists' as check, to_regclass('public.catalyst_notebook_entries') is not null as ok
union all
select 'row level security on', coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.catalyst_notebook_entries')), false)
union all
select 'four own-row policies', (select count(*) = 4 from pg_policies where schemaname = 'public' and tablename = 'catalyst_notebook_entries'
  and roles = '{authenticated}' and coalesce(qual, with_check) like '%auth.uid()%')
union all
select 'anon has no access', not exists (select 1 from information_schema.role_table_grants
  where table_schema = 'public' and table_name = 'catalyst_notebook_entries' and grantee in ('anon', 'PUBLIC'))
union all
select 'learners may update notes only', (select array_agg(column_name::text order by column_name) from information_schema.column_privileges
  where table_schema = 'public' and table_name = 'catalyst_notebook_entries' and grantee = 'authenticated' and privilege_type = 'UPDATE') = array['corrections']
union all
select 'append-only trigger present', exists (select 1 from pg_trigger where tgname = 'catalyst_notebook_append_only' and not tgisinternal)
union all
select 'one copy per sentence', to_regclass('public.catalyst_notebook_entries_identity') is not null;

-- Counts per language (no text). Empty until the app's sync (8C) is switched on.
select language, count(*) as entries, sum(jsonb_array_length(corrections)) as notes
from public.catalyst_notebook_entries group by language order by language;
