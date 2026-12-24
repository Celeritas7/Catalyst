-- ============================================================
-- Catalyst Phase 8A: the sentence notebook in the learner's own account.
-- Run once in the Supabase SQL editor (Catalyst project). Safe to re-run.
-- Review docs/PHASE8_NOTEBOOK_SYNC.md first; check afterwards with
-- sql/catalyst-notebook-verify.sql (read-only).
--
-- One row per notebook entry, the same fields as the device notebook
-- (js/catalyst-notebook.js, version 1). The copy on the device stays primary;
-- the app (8B/8C) uploads only new entries and new notes.
--
-- Guarantees, enforced by the database for every signed-in client:
--   * a learner reads, adds and removes only their own rows (anon: nothing);
--   * an original can never be changed: only `corrections` is updatable;
--   * notes can only be added, never edited or removed;
--   * the same limits as the device notebook (fields, lengths, characters);
--   * the same sentence (original, lesson, meaning, meaning language, date,
--     activity) is stored at most once per account and language.
-- Deleting the account deletes its notebook rows. Nothing else changes.
-- ============================================================
begin;

-- Blank as the app sees it (JavaScript trim): spaces, newlines, tabs and the full-width space 　.
create or replace function public.catalyst_notebook_blank(value text)
returns boolean language sql immutable as $$
  select value ~ '^[\t\n\v\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]*$'
$$;

-- Note list: [{ text, createdAt, source: 'user-entered' }, ...], exactly these keys.
create or replace function public.catalyst_notebook_notes_valid(notes jsonb)
returns boolean language sql immutable as $$
  select jsonb_typeof(notes) = 'array'
     and jsonb_array_length(notes) <= 1000
     and not exists (
       select 1 from jsonb_array_elements(notes) n
       where jsonb_typeof(n) <> 'object'
          or (select array_agg(k order by k) from jsonb_object_keys(n) k) <> array['createdAt','source','text']
          or jsonb_typeof(n->'text') <> 'string'
          or jsonb_typeof(n->'createdAt') <> 'string'
          or n->>'source' <> 'user-entered'
          or public.catalyst_notebook_blank(n->>'text') or char_length(n->>'text') > 5000
          or public.catalyst_notebook_blank(n->>'createdAt') or char_length(n->>'createdAt') > 40)
$$;

create table if not exists public.catalyst_notebook_entries (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  language text not null check (char_length(language) <= 35 and language ~ '^[a-z]{2,3}(-[a-zA-Z0-9]{2,8})*$'),
  entry_id text not null check (char_length(entry_id) between 1 and 255 and not public.catalyst_notebook_blank(entry_id)),
  original text not null check (char_length(original) <= 5000 and not public.catalyst_notebook_blank(original)),
  lesson text not null default '' check (char_length(lesson) <= 100 and lesson ~ '^[a-z0-9_-]*$'),
  meaning text not null default '' check (char_length(meaning) <= 5000),
  meaning_language text not null check (char_length(meaning_language) <= 35 and meaning_language ~ '^[a-z]{2,3}(-[a-zA-Z0-9]{2,8})*$'),
  created_at text not null check (char_length(created_at) <= 40 and not public.catalyst_notebook_blank(created_at)),  -- kept exactly as on the device
  activity_id text check (activity_id is null or (char_length(activity_id) <= 100 and activity_id ~ '^[a-z0-9-]+$')),
  corrections jsonb not null default '[]'::jsonb check (public.catalyst_notebook_notes_valid(corrections)),
  synced_at timestamptz not null default now(),
  primary key (user_id, language, entry_id)
);

-- Same sentence at most once per account and language (the device notebook's identity; ids may differ).
create unique index if not exists catalyst_notebook_entries_identity
  on public.catalyst_notebook_entries (user_id, language, md5(
    original || E'\x1f' || lesson || E'\x1f' || meaning || E'\x1f' || meaning_language || E'\x1f' ||
    created_at || E'\x1f' || coalesce(activity_id, '')));

-- Originals never change; notes are only added.
create or replace function public.catalyst_notebook_append_only()
returns trigger language plpgsql as $$
begin
  if (new.user_id, new.language, new.entry_id, new.original, new.lesson, new.meaning, new.meaning_language, new.created_at, new.activity_id)
     is distinct from (old.user_id, old.language, old.entry_id, old.original, old.lesson, old.meaning, old.meaning_language, old.created_at, old.activity_id) then
    raise exception 'Notebook originals cannot be changed' using errcode = 'check_violation';
  end if;
  if not (new.corrections @> old.corrections) then
    raise exception 'Notebook notes can only be added' using errcode = 'check_violation';
  end if;
  new.synced_at := now();
  return new;
end $$;
drop trigger if exists catalyst_notebook_append_only on public.catalyst_notebook_entries;
create trigger catalyst_notebook_append_only before update on public.catalyst_notebook_entries
  for each row execute function public.catalyst_notebook_append_only();

alter table public.catalyst_notebook_entries enable row level security;
drop policy if exists catalyst_notebook_read on public.catalyst_notebook_entries;
create policy catalyst_notebook_read on public.catalyst_notebook_entries for select to authenticated
  using (user_id = auth.uid());
drop policy if exists catalyst_notebook_add on public.catalyst_notebook_entries;
create policy catalyst_notebook_add on public.catalyst_notebook_entries for insert to authenticated
  with check (user_id = auth.uid());
drop policy if exists catalyst_notebook_add_notes on public.catalyst_notebook_entries;
create policy catalyst_notebook_add_notes on public.catalyst_notebook_entries for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists catalyst_notebook_remove on public.catalyst_notebook_entries;
create policy catalyst_notebook_remove on public.catalyst_notebook_entries for delete to authenticated
  using (user_id = auth.uid());

-- Explicit privileges, independent of project default grants.
revoke all on public.catalyst_notebook_entries from public, anon, authenticated;
grant select, delete on public.catalyst_notebook_entries to authenticated;
grant insert (user_id, language, entry_id, original, lesson, meaning, meaning_language, created_at, activity_id, corrections)
  on public.catalyst_notebook_entries to authenticated;
grant update (corrections) on public.catalyst_notebook_entries to authenticated;
grant all on public.catalyst_notebook_entries to service_role;
revoke all on function public.catalyst_notebook_append_only() from public, anon, authenticated;

commit;
