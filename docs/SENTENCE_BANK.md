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
