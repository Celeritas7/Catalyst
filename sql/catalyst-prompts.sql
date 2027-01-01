-- ============================================================
-- Catalyst: "My practice prompts" in the learner's own account.
-- Run once in the Supabase SQL editor (Catalyst project). Safe to re-run.
-- Check afterwards with sql/catalyst-prompts-verify.sql (read-only).
--
-- Prompts are the learner's own starter messages for practice chats. Unlike
-- notebook entries they can be edited and removed. The copy on the device stays
-- primary (js/catalyst-prompts.js); a removed prompt is kept as an empty
-- tombstone so the removal reaches other devices.
--
-- Guarantees, enforced by the database for every signed-in client:
--   * a learner reads, adds and changes only their own rows (anon: nothing);
--   * an older copy never overwrites a newer one (updated_at only moves forward);
--   * the same limits as the app (title 120, text 10,000, "where I am" 200).
-- Deleting the account deletes its rows. Nothing else changes.
-- ============================================================
begin;

create table if not exists public.catalyst_practice_prompts (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  prompt_id text not null check (char_length(prompt_id) between 1 and 100 and prompt_id ~ '^[a-z0-9-]+$'),
  title text not null default '' check (char_length(title) <= 120),
  body text not null default '' check (char_length(body) <= 10000),
  progress text not null default '' check (char_length(progress) <= 200),
  language text not null default '' check (language = '' or (char_length(language) <= 35 and language ~ '^[a-z]{2,3}(-[a-zA-Z0-9]{2,8})*$')),
  created_at text not null check (char_length(created_at) <= 40 and created_at ~ '^\d{4}-\d{2}-\d{2}T'),
  updated_at text not null check (char_length(updated_at) <= 40 and updated_at ~ '^\d{4}-\d{2}-\d{2}T'),
  deleted boolean not null default false,
  check (case when deleted then title = '' and body = '' and progress = ''
              else btrim(title, E' \t\n\r\u3000') <> '' and btrim(body, E' \t\n\r\u3000') <> '' end),
  primary key (user_id, prompt_id)
);

-- An older copy never replaces a newer one; the owner and id never change.
create or replace function public.catalyst_prompts_newer_only()
returns trigger language plpgsql as $$
begin
  if (new.user_id, new.prompt_id) is distinct from (old.user_id, old.prompt_id) then
    raise exception 'Prompt owner and id cannot be changed' using errcode = 'check_violation';
  end if;
  if new.updated_at::timestamptz <= old.updated_at::timestamptz then
    return null;  -- keep the newer stored copy; the update is skipped
  end if;
  return new;
end $$;
drop trigger if exists catalyst_prompts_newer_only on public.catalyst_practice_prompts;
create trigger catalyst_prompts_newer_only before update on public.catalyst_practice_prompts
  for each row execute function public.catalyst_prompts_newer_only();

alter table public.catalyst_practice_prompts enable row level security;
drop policy if exists catalyst_prompts_read on public.catalyst_practice_prompts;
create policy catalyst_prompts_read on public.catalyst_practice_prompts for select to authenticated
  using (user_id = auth.uid());
drop policy if exists catalyst_prompts_add on public.catalyst_practice_prompts;
create policy catalyst_prompts_add on public.catalyst_practice_prompts for insert to authenticated
  with check (user_id = auth.uid());
drop policy if exists catalyst_prompts_change on public.catalyst_practice_prompts;
create policy catalyst_prompts_change on public.catalyst_practice_prompts for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Explicit privileges, independent of project default grants. No delete: removal is a tombstone.
revoke all on public.catalyst_practice_prompts from public, anon, authenticated;
grant select on public.catalyst_practice_prompts to authenticated;
grant insert (user_id, prompt_id, title, body, progress, language, created_at, updated_at, deleted),
  update (user_id, prompt_id, title, body, progress, language, created_at, updated_at, deleted)
  on public.catalyst_practice_prompts to authenticated;
grant all on public.catalyst_practice_prompts to service_role;
revoke all on function public.catalyst_prompts_newer_only() from public, anon, authenticated;

commit;
