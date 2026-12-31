# Personal sentence notebook

## Restore an exported notebook

1. Select the learning language used in the export (for example, Burmese).
2. Open My Learning → My sentence notebook → Import / restore notebook.
3. Choose your `catalyst-notebook-*.json` file.
4. Check the destination and preview. Choose **Import into this notebook**.

The destination is the current account's notebook on this device, or the guest
notebook when signed out. The file does not choose an account or sign you in.
Nothing is written until you confirm the preview. You can cancel at any time.

Import merges with existing writing. It keeps existing originals, meanings and
notes, adds missing correction notes, and preserves conflicting versions as
separate sentences. Repeating an import does not duplicate the same records.
If another tab changes this notebook after the preview, review the refreshed
counts and confirm again. Wrong-language files are rejected; change your learning
language in Settings and choose the file again.

Version 1 JSON exports are supported, up to 5 MB and 10,000 entries per import.
Invalid fields or unsupported formats are rejected as a whole. Keep the original
export if you see an error. A failed save leaves the preview available for retry;
no successful import is reported until storage accepts the complete notebook.

## Check a file before importing

A single invalid entry makes the app reject the whole file, and its message does
not say which entry. Before importing a generated file, run:

```
node tools/check_notebook.cjs catalyst-notebook-ja.json --language ja
```

It lists each problem with the entry number, id and field, and confirms that
Catalyst's own import accepts the file and that importing it twice adds nothing.
Add `--strict` to also fail on the generated-file rules in
[Phase 7](PHASE7_WORK_JAPANESE.md) (fixed dates, note labels). It prints ids and
lengths, never your writing, and reads the file locally.

## Find sentences

Under **Saved sentences**, type in **Search originals and notes** to show only the
sentences whose original or correction notes contain the text. Case and
full-width/half-width differences are ignored. The notebook shows 50 sentences
at a time; choose **Show … more** for the next ones.

When the notebook holds imported work Japanese corrections
([Phase 7](PHASE7_WORK_JAPANESE.md)), chips show **All**, **Phrase fixes**,
**Messages** or **Other** (your own sentences). Filtering and searching only
change what is shown; nothing is saved or sent.

## Save guided writing

Open a guided activity's **Use it yourself** step. Write your sentence and,
optionally, what you intended to say in your selected meaning language. Tap
**Save to notebook**, then **Open notebook**. The activity name and any available
lesson link appear alongside your unchanged original. Add corrections separately.

Saving the same activity writing and meaning again does not duplicate it. Editing
the writing or meaning and saving creates another original attempt. Saving does
not grade the sentence or complete the activity. Existing **Save draft** and
**Complete activity** controls retain their previous behavior; the optional
meaning in the notebook section is saved with **Save to notebook**.

## Storage and privacy

All notebook operations use this device's browser storage, separately for each
account (or guest) and learning language. Imports are read in the browser without
uploading their contents. Signing in does not move guest writing automatically;
you can export it, sign in and explicitly import it into your account notebook.
This separation is organizational, not encryption against someone with access to
the same browser. Export periodically to retain a copy outside the browser.

No shared vocabulary, ratings or Akatsuki contracts are modified.

## Keep my notebook in my account

When signed in, My sentence notebook has **Keep my notebook in my account**
([Phase 8](PHASE8_NOTEBOOK_SYNC.md)). It is on by default on every device where
you sign in; untick it to keep one device's notebook there only. When on, Catalyst keeps a copy of this language's notebook in your
Catalyst account and syncs as soon as you sign in (on any screen), when you open the notebook, save, import, press
**Sync now**, or come back online, so an import on one device reaches your
other signed-in devices.

- Only your account can read the copy. Originals are never changed and notes are
  only added; the database enforces both.
- Syncing merges like import: nothing is duplicated and nothing on the device is
  lost. The device notebook keeps working offline.
- Guest notebooks are never uploaded.
- Sentences already saved under your account on a device are merged into the
  account copy the first time that device syncs.
- **Remove my notebook from my account** deletes the account copy for this
  language after confirmation and turns sync off. The device notebook is not
  changed.
- Exports and recovery files work as before.

## Practise phrase fixes ("Say it naturally")

With Japanese selected and imported phrase fixes (`jcorr-phr-` ids) in the
notebook, Practice shows **Say it naturally**: see what you wrote, optionally type
the business form, reveal the 自然な形 / 言い換え / 例文 lines, and mark Again or
Good. The notebook is only read. Drill progress is kept separately on this device
for the current account (or guest) and is included in recovery files, not in
notebook exports or account sync. See [Phase 7](PHASE7_WORK_JAPANESE.md).

## Practise messages ("Rewrite a message")

With Japanese selected and imported messages (`jcorr-msg-` ids), Practice also
shows **Rewrite a message**: read what you wrote, type your own business rewrite,
then compare it with the natural version and see which of your phrase fixes it
uses. Your latest rewrite of each message is kept on this device (shown as "Last
time you wrote") and in recovery files, never in the notebook, notebook exports or
account sync.

## My practice prompts

Below My sentence notebook on the Notebook tab, **My practice prompts** keeps your
starter messages for practice chats. Add a title, the prompt text and an optional
"where I am" line (for example "Continue from stage 4."); **Copy** puts the text and
that line on the clipboard to paste into the chat. Prompts can be edited or removed,
are included in recovery files, and sync with your account while **Keep my notebook
in my account** is on (after `sql/catalyst-prompts.sql` has been run once).
