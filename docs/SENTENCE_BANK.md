# Fixed practice-sentence bank (Burmese first)

A steady, hand-written bank of practice sentences, used in place of live AI
generation (which stays paused at a daily limit of zero). No model calls, quota
or network are involved.

## What is here

- `data/sentence-bank/my.yaml`: the source. 72 Burmese sentences, 3 for each of
  the 24 concepts in `data/grammar.yaml`, built from 52 KG Chart Burmese words
  (Burmese and Marathi copied exactly from KG Chart's vocabulary on 2026-12-12).
  Each sentence has the Burmese text, the grammar highlight, English and Marathi
  meanings and the KG words it uses.
- `tools/build_sentence_bank.mjs`: checks the bank (concept ids exist, at least 3
  sentences per concept, highlights and KG words appear in the text, no repeats,
  `checked` stays false) and adds the Devanagari line with the same pinned
  Burmese converter the lessons use.
- `data/sentence-bank/my.built.json`: generated bank with Devanagari lines.
- `js/catalyst-bank.js`: generated app copy. Each lesson's Learn tab shows a
  "More Burmese sentences" step-through (reveal meaning, previous/next) when
  Burmese is one of the lesson languages. It is bundled, so it works offline.
- `sql/catalyst-bank-my.sql`: generated draft for Supabase (one new read-only
  table `catalyst_bank_sentences` plus the 72 rows). **Not applied.**

All sentences are drafts: Marathi meanings use the male speaker's forms
(ကျွန်တော်, -तो), and every sentence awaits native-speaker review.

## Rebuild

```
npm ci --ignore-scripts     # once
node tools/build_sentence_bank.mjs          # or --check to write nothing
```

## Not done yet (each needs the owner's go-ahead)

1. Native-speaker review of the 72 sentences.
2. Loading into Supabase: review and run `sql/catalyst-bank-my.sql` once in the
   SQL editor. The app can also bundle `my.built.json` and work without this step.
3. Japanese and Chinese banks in the same format.

## Everyday talk (conversation lines)

- `data/sentence-bank/my-talk.yaml`: short, everyday spoken Burmese lines grouped
  by topic, in the order they come up (first topic: greetings and small talk).
  Each line has the Burmese text and English and Marathi meanings; the builder
  adds the Devanagari line. Same rules as the bank: hand-written, male speaker's
  forms, `checked` stays false until a native speaker reviews the lines.
- The same `tools/build_sentence_bank.mjs` run checks them, writes
  `data/sentence-bank/my-talk.built.json` and adds `topics` to the Burmese entry in
  `js/catalyst-bank.js`. There is no database table for these lines.
- In the app, when a language has topics, the Start speaking card offers
  **Lesson sentences** or **Everyday talk** (remembered as `settings.speakSet`).
  Everyday talk uses the usual speaking session; ratings go to the same drill
  device record under `speak:talk:<lang>:<topic>:<n>` ids, with `talk:<topic>`
  as the concept.
- A line can name the line it answers (`re`); the session then shows and plays
  that line first ("They say") and asks for the answer.
- The lines are part of the audio list (`tools/audio_inventory.py texts_for`), so
  the usual `python tools/gen_catalyst_audio.py --lang my` run records any that
  are missing, and Me → Recordings lists them as "Everyday line".
