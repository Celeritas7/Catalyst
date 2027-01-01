# Phase 7 — Work Japanese from your corrections

The learner writes work messages in Japanese (chat and email) and has them corrected.
A separate extraction session turns the correction notes into a notebook import file,
`catalyst-notebook-ja.json`, containing two kinds of entry:

- **Phrase fixes:** what the learner wrote → the natural business form, with
  alternatives and one example sentence (for example 手が空いているとき → お手すきの際に).
- **Whole messages:** the learner's original message and the natural rewrite.

Names, companies and part numbers are anonymised (〇〇さん, 〇〇社, 〇〇) before the file
is built. The learner imports it through My Learning → My sentence notebook →
Import / restore notebook with Japanese as the learning language. Phase 7 helps the
learner **practise** this material, not just store it.

## Boundaries (every step)

- Originals and correction notes are never changed. Practice progress is kept in
  separate records.
- Everything stays in this device's browser storage and works offline, as the
  notebook does today ([Notebook](NOTEBOOK.md)). Nothing is sent to a server or an
  AI service. No Supabase schema changes.
- The learner's phrase data is never committed. Tests and documentation use
  made-up examples only.
- One small PR per step.

Exception (learner's decision, 2026-12-24): [Phase 8](PHASE8_NOTEBOOK_SYNC.md)
adds an opt-in copy of the notebook in the learner's own account. Drill records
stay on the device.

## Import file rules (agreed with the extraction session)

The notebook format is version 1 of `js/catalyst-notebook.js`. The app recognises an
entry by its original, lesson, meaning, meaning language, date and activity, **not by
its id**, and it rejects the whole file for one bad entry. So:

1. **Fixed, unique dates.** The entry's `createdAt` is the correction date plus N
   seconds, where N is the number in the entry's id (`jcorr-phr-0042` → +42 s), as an
   ISO time such as `2026-12-01T00:00:42Z`. Its note has the same `createdAt`. Never
   the current time; never N from row order (inserting a row would move later dates
   and re-importing would add copies).
2. **Build only from the final review sheet.** After import, an edited original
   becomes a second entry and a revised note becomes a second note; neither
   replaces the old one.
3. **Exact shape, nothing extra.**
   - Top level: `{ "language": "ja", "version": 1, "entries": [...] }`
   - Entry: `{ id, original, lesson: "", meaning: "", meaningLanguage: "en", createdAt, corrections: [ note ] }`
   - Note: `{ text, createdAt, source: "user-entered" }`
   - No other fields at any level; `lesson` and `meaning` must be present even when empty.
4. **Limits.** Originals and notes up to 5,000 characters, no blank notes, no
   duplicate ids, at most 10,000 entries and 5 MB per file.
5. **Note format.** Phrase fix: `自然な形: …` / `言い換え: A / B` / `例文: …`, one per
   line (leave out 言い換え when there are no alternatives; a full-width colon `：` is
   also accepted). Whole message: the natural rewrite only, without labels.
6. **`lesson` stays empty** unless the learner decides otherwise. It cannot be changed
   after import without creating copies.

Ids are `jcorr-phr-NNNN` (phrase fixes) and `jcorr-msg-NNNN` (messages). Later steps
use these prefixes to tell the two kinds apart; no extra field is needed.

## Steps

### 7-0 — First import (learner, no code)

Export a notebook backup, then import the file on desktop with Japanese selected.
Pass: the preview shows as many new sentences as the file has entries and no
conflicting copies; importing the same file again adds nothing.

### 7A — File checker — implemented

`node tools/check_notebook.cjs <file.json> [--language ja] [--strict] [--json]`

- **Errors** (the app would reject the file) name the entry number, id, field and
  reason, for example `entry 4 (jcorr-msg-0001) note 1: text is 5,001 characters
  (limit 5,000)`. Covered: unsupported fields, note source, lengths, blank text,
  lesson characters, missing meaning/meaningLanguage, dates, duplicate ids, wrong
  language, size and entry limits.
- After its own checks it runs the app's `parseImport` and `merge`, and confirms a
  second import adds nothing. If the app rejects a file the checker passed, that is
  reported as an error, so a passing file is one the app accepts.
- **Warnings** (importable, but against the rules above): `createdAt` not equal to
  correction date + id number, note date different from the entry's, entries the app
  would merge into one, phrase-fix notes without `自然な形:` or `例文:`, message notes
  with labels, more than one note, a non-empty lesson. Generated-file warnings apply
  only to `jcorr-` ids. `--strict` fails on warnings; the extraction session should
  run with `--strict` before every export.
- Exit codes: 0 importable, 1 errors (or warnings with `--strict`), 2 unreadable file
  or wrong arguments. `--json` prints `{ ok, importable, errors, warnings, summary }`.
- Prints only entry numbers, ids, field names and lengths, never the writing.

Tests: `tests/notebook-check.test.cjs` (made-up data). One test applies more than 30
single-field changes and requires the checker to pass exactly the files that
`parseImport` accepts, so the two stay in step if the notebook rules change.

### 7B — Work Japanese view in My sentence notebook — implemented

Filter chips All / Phrase fixes / Messages / Other (by id prefix), a search box over
originals and notes, and paged rendering so a few hundred entries stay quick on an
iPad. Read-only; no data changes. Starts after the learner's 7-0 import.

- Chips appear only when the notebook has at least one `jcorr-phr-` or `jcorr-msg-`
  entry, so other notebooks look as before. Each chip shows its count within the
  current search.
- Search (every notebook) matches originals and correction notes, ignoring case and
  full-width/half-width differences (NFKC). It shows "N of M sentences".
- The first 50 matching entries are shown, then "Show 50 more". Changing the filter
  or search starts again from the first 50.
- Helpers `kind`, `matches` and `view` in `js/catalyst-notebook.js`; nothing is
  written to storage and no request is made. Tests: `tests/notebook-view.test.cjs`
  (made-up data).

### 7C — "Say it naturally" drill (Practice) — implemented

Decided: lives in **Practice**; **self-marking plus an optional typed answer**.

- Shows what the learner wrote; they recall the business form, optionally typing it.
- Reveal shows the 自然な形 / 言い換え / 例文 lines (the whole note if the labels are
  missing). A typed answer is compared, after trimming spaces and punctuation, with
  自然な形 and each 言い換え and shown as "matches" or "differs"; it is not a grade.
- The learner marks Again or Good. Sets of 10, due phrases first; reuse the Phase 4
  review scheduling if its interface fits.
- Progress is a separate record per study account (or guest) and target language,
  included in the existing backup/recovery export, and works offline.

Implemented (agreed outline, 2026-12-26):

- A "Say it naturally" card in the main Practice screen, shown only when Japanese
  is the learning language and the notebook has `jcorr-phr-` entries with a note.
  Messages are left for 7D.
- Reveal reads the entry's newest note. A typed answer is compared after NFKC and
  removing spaces and punctuation; 言い換え alternatives are split on `/` or `／`.
- Sets: due phrases (oldest due first), then unseen ones in notebook order, at most
  10. Good and Again go through the Phase 4 `record` (1, 3, 7, 14, 30 days; Again
  is due the next day; the 24-hour independence rule applies). An Again card does
  not return within the same set. When nothing is due, "Practise N early" runs the
  not-yet-due phrases without saving any mark, so no date changes.
- Records: `catalyst_drill_v1:<scope>:<language>`, the Phase 4 review format,
  keyed by entry id, with ids, dates and counts only (no phrase text, no typed
  answers). They are not in Today's due count, the Mistakes list or the Phase 8
  notebook sync. A restore that renames an entry id (`-import-1`) starts that
  phrase as unseen.
- Recovery files carry a `drill` record (at most 52 records per file now). App
  versions before 7C reject recovery files that contain one.
- Helpers in `js/catalyst-drill.js`. Tests: `tests/drill.test.cjs` (made-up data,
  including the compiled release and a recovery round trip).

### 7D — Message rewrite practice — implemented

Shows the original message; the learner writes their own rewrite, then sees it next
to the natural version, with the phrase fixes whose 自然な形 appears in that rewrite
listed underneath. Decided: rewrites are **never saved to the notebook**, only as
drill records (same ownership, export and offline rules as 7C).

Implemented (agreed outline and preview, 2026-12-26):

- A "Rewrite a message" card in the main Practice screen, shown only when Japanese
  is the learning language and the notebook has `jcorr-msg-` entries with a note.
- The learner sees the original message and may type a rewrite (or reveal without
  one). The reveal shows their rewrite next to the natural version (the entry's
  newest note), side by side on wide screens and stacked on narrow ones.
- "Phrases in this message" lists the phrase fixes whose 自然な形 appears in the
  natural version, in order, each ticked when the learner's rewrite contains it too.
  Matching uses the 7C normalising (NFKC, spaces and punctuation ignored); a
  自然な形 shorter than two characters is not listed. Matches are highlighted in both
  texts. There is no grade.
- Again / Good use the 7C rules and the same `catalyst_drill_v1` record (keyed by
  entry id, so phrase and message progress never collide). Sets of 5: due messages,
  then unseen ones. "Practise N early" saves no marks.
- **Latest rewrite** (Aniket's choice, 2026-12-26): the last non-blank rewrite of
  each message is kept in `catalyst_rewrite_v1:<scope>:<language>` as
  `{ version: 1, items: { <entry id>: { text, savedAt } } }` (up to 5,000
  characters) and shown as "Last time you wrote" before the next attempt. It is
  saved when the learner marks the message, including in early practice; a blank
  rewrite keeps the previous one. Not in the notebook, notebook exports, Today,
  Mistakes or the Phase 8 sync.
- Recovery files carry a `rewrite` record (at most 62 records per file now); a
  conflicting restore keeps the device's rewrite for each message and retains the
  incoming copy. App versions before 7D reject recovery files that contain one.
- Helpers in `js/catalyst-drill.js`. Tests: `tests/rewrite.test.cjs` (made-up data,
  including the compiled release and a recovery round trip).

### 7E — Links to existing grammar lessons — implemented

A small committed pattern list (general grammar, no personal data), for example
でしょうか → `politeness`, ので → `because`, ません → `negation`. Matching concept pages
get a "From your work messages (on this device)" section read only from the local
notebook.

Implemented (agreed outline and preview, 2026-12-26):

- On the Learn tab of a lesson, under the examples, a "From your work messages" panel
  shows how many work corrections match, a chip per pattern with its count, and the
  first 3 matches with the pattern highlighted; "Show all N" opens the rest. A phrase
  fix shows its natural form and "You wrote: …"; a message shows its natural version,
  shortened to the part around the first match when long.
- Shown only when Japanese is the learning language and at least one `jcorr-phr-` or
  `jcorr-msg-` entry with a note matches. Other lessons, languages and notebooks look
  as before.
- Matching uses the **natural form** only: the 自然な形 line of the newest note (the
  whole note when it has no labels) or the message's natural version, never the
  learner's original, 言い換え or 例文. Compared after the 7C normalising (NFKC,
  spaces and punctuation ignored). One correction can appear in several lessons.
- Pattern list (`GRAMMAR_PATTERNS`): politeness でしょうか / ございます / いたします;
  because ので / ですから; negation ません / ないで / なかった; yes/no question ですか /
  ますか; past ました / でした; ongoing action ています / ております; want to たいです /
  たいと; ability できます / できる; experience たことがあ; future 予定です / つもり;
  from/until まで; seeking agreement ですね / ますね. Short or ambiguous forms (から,
  か, particles) are left out.
- Read-only: nothing is saved, no new records, no change to backups, recovery files or
  the Phase 8 sync, no requests.
- Helpers `grammarLinks`, `naturalText` and `snippet` in `js/catalyst-drill.js`.
  Tests: `tests/grammar-links.test.cjs` (made-up data, including the compiled release).

### 7F — New business-Japanese lessons (content)

Japanese-only guided activities in the Phase 6P style: reported speech 〜とのことです,
requests 〜ていただけますか / 〜いただけますと幸いです, humble and respectful verbs
(拝見する, いたす, ご確認ください), softening phrases (恐れ入りますが). Newly written,
anonymised examples, marked as drafts awaiting review.

Agreed outline (2026-12-26): four guided activities in the existing Phase 6P
format, no new screens, one PR each, all linked from the `politeness` lesson,
with Marathi and English guidance. Every example is newly made up; none comes
from the learner's notes. All stay `reviewStatus: 'draft'`.

1. **7F-1 Requests** (`ja-work-requests`): 〜ていただけますか (a direct question,
   expects yes or no; chat, phone, face to face) versus 〜いただけますと幸いです
   (a softer stated wish, common in emails, not for urgent or spoken requests).
   Worked forms: 送る → 送って → 送っていただけますか / 送っていただけますと幸いです,
   and ご + noun without て (ご確認いただけますか). Four new examples are appended to
   `politeness:ja` (indices 3–6), pinned to content commit
   `c824d58629d27f68e43c31d77a17618aacbcc1f1`. Choice answers in order:
   いただけますか, いただけますと幸いです, いただけますか, いただけますと幸いです.
2. **7F-2 Softeners** (`ja-work-softeners`): 恐れ入りますが (a general apology for
   interrupting, before any request or question) versus お手数ですが (acknowledges
   real effort the other person must make). Each choice prompt states whether the
   learner wants to acknowledge effort; 恐れ入りますが is not called wrong before an
   effortful request. Four new examples are appended to `politeness:ja`
   (indices 7–10), pinned to content commit `5c2a7255aa224f800012570973b3008839e5c31b`.
   Choice answers in order: 恐れ入りますが, お手数ですが, 恐れ入りますが, お手数ですが.
3. **7F-3 Humble and respectful verbs** (`ja-work-keigo-verbs`): decide by whose
   action it is. Your own: humble 拝見します, いたします. The other person's:
   respectful ご覧ください (added as the partner of 拝見する), ご確認ください. A detail
   explains that ご連絡いたします stays humble despite ご. Four new examples are
   appended to `politeness:ja` (indices 11–14), pinned to content commit
   `8f07aa9373f274e3f86aa79d4167e71f4c4aa390`. Choice answers in order:
   拝見します, ご覧ください, いたします, ご確認ください.
4. **7F-4 Reported messages** (`ja-work-reported`): 〜とのことです (passing on a
   specific person's message at work, formal) versus hearsay 〜そうです (general
   information, also casual). A detail says this is not a strict rule. Four new
   examples are appended to `politeness:ja` (indices 15–18), pinned to content
   commit `a0d65067b2782c5103036cbc3a1bbf308683863e`. Choice answers in order:
   とのことです, そうです, とのことです, そうです.

### 7H — More business-Japanese lessons (content)

Planned 2026-12-27, paused for the redesign and resumed 2027-01-01, when the
learner chose this track. Six guided activities in the same format, one PR each,
linked from `politeness`, all made-up examples, `reviewStatus: 'draft'`:
apologising, declining, reporting progress, asking permission, saying
"understood", and email openings and closings.

1. **7H-1 Apologising** (`ja-work-apology`): 申し訳ございません (your mistake cost
   someone time, work or trouble) versus 失礼いたしました (a small slip fixed at
   once). A detail mentions すみません, 申し訳ありません, 心よりお詫び申し上げます and
   that 失礼いたしました can also open a late reply. Four new examples are appended
   to `politeness:ja` (indices 19–22), pinned to content commit
   `3f9d950eea9e108d328fac8d5ca81bacaf1e6d8d`. Choice answers in order:
   申し訳ございません, 失礼いたしました, 申し訳ございません, 失礼いたしました.
2. **7H-2 Declining** (`ja-work-declining`): お〜いたしかねます (a formal refusal
   for your company, to a customer or another company, often after あいにく or
   申し訳ございませんが) versus できません (clear and polite, inside your own team
   and for your own plans). A detail mentions giving a reason or alternative,
   できかねます, and the look-alike 〜かねません ("might happen"). Four new examples
   are appended to `politeness:ja` (indices 23–26), pinned to content commit
   `d50e126eb7eace9e202e049392f0f746f8d00214`. Choice answers in order:
   いたしかねます, できません, いたしかねます, できません.
3. **7H-3 Reporting progress** (`ja-work-progress`): 〜次第 (verb stem + 次第:
   as soon as A happens, I will do B; formal, your own next step) versus 〜たら
   (a general "when", casual, and also for past or unexpected events, which 次第
   cannot express). A detail shows a full report pairing 〜ております with 次第 and
   warns against 次第に ("gradually"). Four new examples are appended to
   `politeness:ja` (indices 27–30), pinned to content commit
   `698bbb879adcc4f24a78dc30f7941a9346d4c0b8`. Each choice has its own pair of
   full forms; answers in order: でき次第, 終わったら, 届き次第, 着いたら.
4. **7H-4 Asking permission** (`ja-work-permission`): 〜てもよろしいでしょうか
   (simple permission for a small action now) versus 〜させていただけますか (asking
   someone to allow a favour that depends on their decision and benefits you).
   A detail warns against overusing させていただく and stacking polite forms.
   Four new examples are appended to `politeness:ja` (indices 31–34), pinned to
   content commit `93716dc637736ec85d0a3fd0a9efb38915044336`. Each choice has its
   own pair of full forms; answers in order: 開けてもよろしいでしょうか,
   帰らせていただけますか, 質問してもよろしいでしょうか, 説明させていただけますか.
5. **7H-5 Saying "understood"** (`ja-work-understood`): 承知しました (humble, safe
   for managers, customers and outside contacts; 承知いたしました more polite)
   versus 了解です (friendly, with teammates at your level). A detail covers
   かしこまりました and notes that 了解しました to a manager is debated. Four new
   examples are appended to `politeness:ja` (indices 35–38), pinned to content
   commit `b2df3a31cd2c4ed1f833f311c54dc6ecf6714984`. Choice answers in order:
   承知しました, 了解です, 承知しました, 了解です.
6. **7H-6 Email openings and closings** (`ja-work-email`): お疲れ様です (anyone
   inside your company) versus いつもお世話になっております (people at other
   companies you already deal with), followed by department or company and name,
   both closing with よろしくお願いいたします. A detail covers 初めてご連絡いたします for
   first contact and avoiding ご苦労様です to seniors. The company name 東西物流 is
   fictional. Four new examples are appended to `politeness:ja` (indices 39–42),
   pinned to content commit `206ebc7e7b872a7a5fbf1718d7d33126726636b8`. Choice
   answers in order: お疲れ様です, いつもお世話になっております, お疲れ様です,
   いつもお世話になっております.

7H complete with 7H-6.

Next after 7F: the final 7G device check.

### 7G — Device acceptance

Physical iPad: import, drill, Airplane mode, and a backup round trip that restores
drill progress. Once after 7C and again at the end.

Order: 7A → (learner 7-0) → 7B → 7C → 7G → 7D → 7E → 7F → 7G. Phase 6Q and the
pending physical 6F and native-speaker checks are independent and can interleave.
