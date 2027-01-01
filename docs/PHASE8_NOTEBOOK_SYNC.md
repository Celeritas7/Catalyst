# Phase 8 — Sentence notebook in your account

Until now the sentence notebook lived only in the browser on one device, so a
generated batch (such as the work-Japanese corrections from
[Phase 7](PHASE7_WORK_JAPANESE.md)) had to be imported on every device. Phase 8
keeps a copy in the learner's own Supabase account, so one import reaches every
device where they sign in.

The learner decided this (2026-12-24). It replaces Phase 7's "no Supabase schema
change, nothing sent to a server" for the **notebook only**, under these rules.

## Rules

- One new table, `catalyst_notebook_entries`, in Catalyst's Supabase project.
  Row-level security: a signed-in learner reads, adds and removes only their own
  rows; visitors who are not signed in have no access.
- **Originals never change**, even in the database: learners can update only the
  note list, and a trigger refuses any change to an original (service role
  included). **Notes are only added**, never edited or removed.
- The device copy stays primary and the app keeps working offline; it syncs when
  online. Merging uses the notebook's existing matching (original, lesson,
  meaning, meaning language, date, activity), so nothing is duplicated, and the
  table stores each sentence at most once per account and language.
- Sync is per account ("Keep my notebook in my account"). It was opt-in at first; since 2026-12-27 it is on by default once signed in and can be turned off per device.
  Guest notebooks are never uploaded. Phase 7 drill records stay on the device.
- No AI or other service reads the notebook. Anyone with admin access to the
  Supabase project can see the rows. Deleting the account deletes its rows.
- Tests use made-up entries only; no personal phrase data in the repository.

## Steps (one small PR each)

### 8A — Table and access rules — implemented

- `sql/catalyst-notebook.sql`: the table, limits matching the device notebook
  (allowed fields, 5,000 characters, lesson and id characters, ≤1,000 notes of
  exactly `{text, createdAt, source: "user-entered"}`), "blank" as the app means
  it (including newlines and the full-width space), a one-copy-per-sentence index,
  the append-only trigger, four own-row policies and explicit grants. Safe to re-run.
- `sql/catalyst-notebook-verify.sql`: read-only; every row should say `ok = true`,
  then counts per language (no text).
- `tests/notebook-db.test.cjs` (isolated PGlite database): own rows only, no
  anonymous access, notes added but never changed or removed, originals unchangeable,
  duplicates refused, account deletion, and a parity test requiring the table to
  accept exactly the entries the device notebook accepts.
- No app change: nothing uploads until 8C.

**To install (learner):** in the Supabase dashboard for the Catalyst project, open
SQL Editor, paste `sql/catalyst-notebook.sql` and run it; then run
`sql/catalyst-notebook-verify.sql` and check every row says `ok = true`.
To undo before any sync: `drop table public.catalyst_notebook_entries;`
(this removes only the account copies, never the device notebook).

### 8B — Sync logic — implemented (not yet loaded by the app)

A pure module: read the account's rows for the language → merge into the device
notebook with the existing `merge` → upload entries the account lacks
and new notes (update `corrections` to the
union). Running it twice changes nothing; an interrupted sync is safe to repeat.

`js/catalyst-notebook-sync.js` (`CatalystNotebookSync.sync`, `removeFromAccount`):
- Refuses guest notebooks and any scope other than the signed-in account.
- Reads the account's rows in pages of 1,000 and checks them with the device
  notebook's own validation before merging; a row the device would reject stops
  the sync without changing the device notebook.
- An id already used in the account by a different sentence is uploaded as
  `<id>-sync-N`; the device keeps its id and later syncs pair them by identity.
- If another device writes in between, the database refuses the stale write
  (duplicate or shortened note list) and the sync starts again, at most 3 times.
- "Remove from account" deletes one language's account copy; the device notebook
  is not touched.

Tests: `tests/notebook-sync.test.cjs` runs it against the real 8A SQL in an
isolated PGlite database through a minimal Supabase-style client, as the signed-in
learner, so row-level security, grants and the append-only trigger all apply:
two devices, notes both ways, duplicate sentences under different ids, an id
clash, a concurrent write, guest and other-account separation, languages,
activity entries, more than one page, a rejected row, and removal.

### 8C — App wiring — implemented

In My sentence notebook, when signed in: the sync switch (on by default since 2026-12-27), a status line
(on this device / in my account / waiting to sync), "Sync now", and "Remove my
notebook from my account" (deletes the account copy only, after confirmation).
Turning it on uploads what is already on the device. Update [Notebook](NOTEBOOK.md).

Implemented in `src/app.jsx` (`useNotebookAccountSync`, shown in My sentence
notebook) with `js/catalyst-notebook-sync.js` now loaded by the app:
- The switch is stored per account on this device
  (`catalyst_notebook_sync_v1:<user id>`). Since 2026-12-27 it is **on by default**
  once signed in; a device stays off only after the learner unticks it there
  (stored as `off`). Removing the account copy also stores `off`.
- Since 2026-12-27 it also syncs in the background as soon as the learner is signed in
  and online, on any screen, for the current learning language (`NotebookBackgroundSync`),
  so a new device has the notebook before it is opened; Practice and the notebook refresh
  when that sync adds entries. Syncs never overlap, and a sync with nothing to download
  does not write the device notebook.
- Syncs when the notebook opens, after saving a sentence or note, after an import,
  on **Sync now**, and when the connection returns; never while offline or signed out.
- The header says "saved on this device and in your account" while sync is on.
- Removal asks for confirmation, deletes the account copy for the language, and
  turns sync off; the device notebook is unchanged.

Tests: `tests/notebook-sync-ui.test.cjs` (compiled release, mock account table):
on by default when signed in, a device turned off stays off with no requests, upload on turning back on, upload after saving,
download from another device, removal, failure and retry, turning off, guest,
offline and reconnect.

### 8D — Two-device acceptance

Import the work-Japanese file on desktop → entries appear on the iPad; add a note
offline → it syncs after reconnecting; a backup still round-trips; turning sync off
and removing the account copy leaves both device notebooks intact.

### 8E — My practice prompts — implemented

The learner's own starter messages for practice chats (for example a conversation
partner in another app), on the Notebook tab after My sentence notebook. Unlike
notebook entries, prompts can be edited and removed.

- Each prompt: title (≤120), text (≤10,000), an optional "where I am" line (≤200,
  added after the text when copied), and either "only for this learning language"
  or all languages. Buttons: Copy, Edit, Remove (with confirmation).
- Stored per account (or guest) on this device (`catalyst_prompts_v1:<scope>`),
  included in recovery files (one `prompts` record per owner; restoring keeps the
  later copy of each prompt), and synced with the account copy while **Keep my
  notebook in my account** is on. Guest prompts never upload.
- A removed prompt stays as an empty tombstone so the removal reaches other
  devices; between two copies, the later `updatedAt` wins.
- `sql/catalyst-prompts.sql` (run once; safe to re-run): `catalyst_practice_prompts`
  with own-row security, no delete grant, the app's limits, and a trigger that skips
  any update older than the stored copy. `sql/catalyst-prompts-verify.sql` is the
  read-only check. Until it is run, prompts save on the device and the section says
  the account copy is not set up yet.
- Tests: `tests/prompts.test.cjs` (module, recovery, and sync against the real SQL in
  PGlite as the signed-in learner) and `tests/prompts-ui.test.cjs` (compiled release,
  mock tables). Made-up data only.

Order: 8A → 8B → 8C → 8D. Phase 7B onward can go before or after. 8E is independent.
