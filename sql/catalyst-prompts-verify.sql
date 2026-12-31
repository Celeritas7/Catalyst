-- Check for sql/catalyst-prompts.sql. Read-only: run in the Supabase SQL editor.
-- Every row should say ok = true. Shows only structure and counts, never prompt text.
select 'table exists' as check, to_regclass('public.catalyst_practice_prompts') is not null as ok
union all
select 'row level security on', coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.catalyst_practice_prompts')), false)
union all
select 'three own-row policies', (select count(*) = 3 from pg_policies where schemaname = 'public' and tablename = 'catalyst_practice_prompts'
  and roles = '{authenticated}' and coalesce(qual, with_check) like '%auth.uid()%')
union all
select 'anon has no access', not exists (select 1 from information_schema.role_table_grants
  where table_schema = 'public' and table_name = 'catalyst_practice_prompts' and grantee in ('anon', 'PUBLIC'))
union all
select 'learners cannot delete rows', not exists (select 1 from information_schema.role_table_grants
  where table_schema = 'public' and table_name = 'catalyst_practice_prompts' and grantee = 'authenticated' and privilege_type = 'DELETE')
union all
select 'newer-only trigger present', exists (select 1 from pg_trigger where tgname = 'catalyst_prompts_newer_only' and not tgisinternal);

-- Counts (no text). Empty until the app syncs prompts.
select count(*) filter (where not deleted) as prompts, count(*) filter (where deleted) as removed
from public.catalyst_practice_prompts;
