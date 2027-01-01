// Catalyst: build the fixed practice-sentence bank from data/sentence-bank/<lang>.yaml.
//   node tools/build_sentence_bank.mjs            (every bank: Burmese, Japanese)
//   node tools/build_sentence_bank.mjs --check    (check only, write nothing)
// Writes data/sentence-bank/<lang>.built.json (with Devanagari lines),
// data/sentence-bank/<lang>-talk.built.json when <lang>-talk.yaml (everyday conversation lines) exists,
// js/catalyst-bank.js (the app's bundled copy, shown in each lesson) and
// sql/catalyst-bank-<lang>.sql (a draft table and rows for Supabase).
// Generating SQL does not authorize applying it to a database.
// No model calls, quota or network: sentences are written by hand and only checked here.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const yaml = require('js-yaml');
const GC = require('../js/catalyst-scripts.js');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const checkOnly = args.includes('--check');
const LANGS = ['my', 'ja'];
// Japanese needs a kana reading (r): it drives the Devanagari line and the reading line.
const NEEDS_READING = new Set(['ja']);
const KANA_ONLY = /^[\u3041-\u3096\u30a1-\u30fa\u30fc ]+$/;
const MIN_PER_CONCEPT = 3;

for (const [lang, file] of Object.entries(GC.FILES)) {
  const code = fs.readFileSync(path.join(ROOT, 'vendor/language-utils', `${file}.js`));
  GC.converters[lang] = (await import(`data:text/javascript;base64,${code.toString('base64')}`)).toDev;
}
await GC.loadAll();

const conceptIds = yaml.load(fs.readFileSync(path.join(ROOT, 'data/grammar.yaml'), 'utf8')).map(c => c.id);
const q = (s) => s == null ? 'null' : `'${String(s).replace(/'/g, "''")}'`;
const arr = (a) => `array[${a.map(q).join(', ')}]::text[]`;
const bundle = {};

for (const lang of LANGS) {
  const file = path.join(ROOT, `data/sentence-bank/${lang}.yaml`);
  const src = yaml.load(fs.readFileSync(file, 'utf8'));
  const problems = [];
  if (src.language !== lang) problems.push(`language must be ${lang}`);
  const words = src.words || {};
  for (const [key, w] of Object.entries(words)) {
    if (!/^[a-z0-9_]+$/.test(key)) problems.push(`word ${key}: key must be lower_case_with_underscores`);
    if (!w || !w[lang] || !w.mr) problems.push(`word ${key}: needs ${lang} and mr`);
    if (NEEDS_READING.has(lang) && (!w?.kana || !KANA_ONLY.test(w.kana))) problems.push(`word ${key}: needs a kana reading`);
  }
  const seen = new Set();
  const sentences = [];
  for (const [concept, list] of Object.entries(src.sentences || {})) {
    if (!conceptIds.includes(concept)) problems.push(`${concept}: not a concept id in data/grammar.yaml`);
    if (!Array.isArray(list) || list.length < MIN_PER_CONCEPT) problems.push(`${concept}: needs at least ${MIN_PER_CONCEPT} sentences`);
    (list || []).forEach((x, i) => {
      const at = `${concept} #${i + 1}`;
      for (const f of ['t', 'e', 'mr']) if (!x[f]) problems.push(`${at}: missing ${f}`);
      if (NEEDS_READING.has(lang)) {
        if (!x.r) problems.push(`${at}: missing r (kana reading)`);
        else if (!KANA_ONLY.test(x.r)) problems.push(`${at}: r must be kana and spaces only`);
      }
      if (seen.has(x.t)) problems.push(`${at}: repeats another sentence`);
      seen.add(x.t);
      const h = x.h == null ? [] : Array.isArray(x.h) ? x.h : [x.h];
      if (!h.length) problems.push(`${at}: no highlight`);
      for (const part of h) if (!(x.t || '').includes(part)) problems.push(`${at}: highlight "${part}" is not in the text`);
      const used = x.words || [];
      for (const k of used) {
        if (!words[k]) problems.push(`${at}: word "${k}" is not in the words list`);
        else if (!(x.t || '').includes(words[k][lang])) problems.push(`${at}: word "${k}" (${words[k][lang]}) is not in the text`);
        else if (NEEDS_READING.has(lang) && !(x.r || '').replace(/ /g, '').includes(words[k].kana)) problems.push(`${at}: word "${k}" reading (${words[k].kana}) is not in r`);
      }
      if (x.checked === true) problems.push(`${at}: checked must stay false until a native speaker reviews it`);
      const out = { id: `bank:${lang}:${concept}:${i + 1}`, concept, sort: i + 1, t: x.t, h, e: x.e, mr: x.mr, words: used, checked: false };
      if (x.r) out.r = x.r;
      if (x.dev) out.devOverride = x.dev;
      out.dev = GC.devanagari(out, lang);
      if (!out.dev) problems.push(`${at}: no Devanagari`);
      sentences.push(out);
    });
  }
  const missing = conceptIds.filter(id => !(src.sentences || {})[id]);
  if (problems.length) {
    console.error(`✗ ${problems.length} problem(s) in data/sentence-bank/${lang}.yaml:\n  - ` + problems.join('\n  - '));
    process.exit(1);
  }
  const usedWords = new Set(sentences.flatMap(s => s.words));
  const summary = `${sentences.length} sentences, ${Object.keys(src.sentences).length} concepts, ${usedWords.size} KG Chart words` +
    (missing.length ? `; no sentences yet for ${missing.join(', ')}` : '');
  const talk = buildTalk(lang);
  if (checkOnly) { console.log(`✓ ${lang}: ${summary}${talk ? `; ${talk.summary}` : ''}`); continue; }

  const built = { language: lang, speaker: src.speaker, source: src.source, status: 'draft: awaiting native-speaker review', words, sentences };
  fs.writeFileSync(path.join(ROOT, `data/sentence-bank/${lang}.built.json`), JSON.stringify(built, null, 1) + '\n');
  const byConcept = {};
  for (const s of sentences) (byConcept[s.concept] ||= []).push({ id: s.id, t: s.t, ...(s.r ? { r: s.r } : {}), h: s.h, e: s.e, mr: s.mr, dev: s.devOverride || s.dev, words: s.words });
  bundle[lang] = { speaker: src.speaker, status: 'draft', concepts: byConcept };
  if (talk) {
    fs.writeFileSync(path.join(ROOT, `data/sentence-bank/${lang}-talk.built.json`), JSON.stringify(talk.built, null, 1) + '\n');
    bundle[lang].topics = talk.built.topics.map(tp => ({ id: tp.id, title: tp.title, lines: tp.lines.map(l => ({ id: l.id, t: l.t, ...(l.r ? { r: l.r } : {}), e: l.e, mr: l.mr, dev: l.devOverride || l.dev, ...(l.re ? { re: l.re } : {}) })) }));
  }

  const rows = sentences.map(s => `(${q(s.id)}, ${q(lang)}, ${q(s.concept)}, ${s.sort}, ${q(s.t)}, ${q(s.r)}, ${arr(s.h)}, ${q(s.e)}, ${q(s.mr)}, ${q(s.devOverride || s.dev)}, ${arr(s.words)}, false)`);
  const sql = [
    `-- Generated by tools/build_sentence_bank.mjs from data/sentence-bank/${lang}.yaml. Do not edit by hand.`,
    '-- Draft: not applied. Review before running in the Supabase SQL editor; generating it authorizes nothing.',
    '-- Fixed practice sentences, readable like the grammar content; no browser writes.',
    'create table if not exists public.catalyst_bank_sentences (',
    '  id text primary key,                         -- bank:<lang>:<concept_id>:<n>',
    '  language_code text not null,',
    '  concept_id text not null references public.catalyst_concepts(id) on delete cascade,',
    '  sort_order int not null default 0,',
    '  native_text text not null,',
    '  reading text,                               -- kana for Japanese; null for Burmese',
    "  highlight text[] not null default '{}',",
    "  english_text text not null default '',",
    "  marathi_text text not null default '',",
    '  devanagari text,',
    "  kg_words text[] not null default '{}',      -- word keys from the bank's words list",
    '  checked boolean not null default false,     -- true only after native-speaker review',
    '  updated_at timestamptz not null default now()',
    ');',
    'alter table public.catalyst_bank_sentences add column if not exists reading text;',
    'alter table public.catalyst_bank_sentences enable row level security;',
    "drop policy if exists \"catalyst bank read\" on public.catalyst_bank_sentences;",
    'create policy "catalyst bank read" on public.catalyst_bank_sentences for select using (true);',
    'revoke insert, update, delete on public.catalyst_bank_sentences from anon, authenticated;',
    'grant select on public.catalyst_bank_sentences to anon, authenticated;',
    '',
    'insert into public.catalyst_bank_sentences (id, language_code, concept_id, sort_order, native_text, reading, highlight, english_text, marathi_text, devanagari, kg_words, checked) values',
    rows.join(',\n'),
    'on conflict (id) do update set sort_order = excluded.sort_order, native_text = excluded.native_text, reading = excluded.reading, highlight = excluded.highlight, english_text = excluded.english_text, marathi_text = excluded.marathi_text, devanagari = excluded.devanagari, kg_words = excluded.kg_words, updated_at = now();',
    '',
  ].join('\n');
  fs.writeFileSync(path.join(ROOT, `sql/catalyst-bank-${lang}.sql`), sql);
  console.log(`✓ ${lang}: ${summary}${talk ? `; ${talk.summary}` : ''}`);
}

// Everyday conversation lines, grouped by topic (data/sentence-bank/<lang>-talk.yaml). Optional per language.
function buildTalk(lang) {
  const file = path.join(ROOT, `data/sentence-bank/${lang}-talk.yaml`);
  if (!fs.existsSync(file)) return null;
  const src = yaml.load(fs.readFileSync(file, 'utf8'));
  const problems = [];
  if (src.language !== lang) problems.push(`language must be ${lang}`);
  if (!Array.isArray(src.topics) || !src.topics.length) problems.push('needs at least one topic');
  const seenTopics = new Set(), seen = new Set();
  const topics = (src.topics || []).map((tp, ti) => {
    const at = `topic #${ti + 1}`;
    if (!/^[a-z0-9_]+$/.test(tp?.id || '')) problems.push(`${at}: id must be lower_case_with_underscores`);
    if (seenTopics.has(tp?.id)) problems.push(`${at}: repeats topic id ${tp.id}`);
    seenTopics.add(tp?.id);
    if (!tp?.title) problems.push(`${at}: missing title`);
    if (!Array.isArray(tp?.lines) || tp.lines.length < MIN_PER_CONCEPT) problems.push(`${tp?.id || at}: needs at least ${MIN_PER_CONCEPT} lines`);
    const lines = (tp?.lines || []).map((x, i) => {
      const where = `${tp.id} #${i + 1}`;
      for (const f of ['t', 'e', 'mr']) if (!x[f]) problems.push(`${where}: missing ${f}`);
      if (NEEDS_READING.has(lang)) {
        if (!x.r) problems.push(`${where}: missing r (kana reading)`);
        else if (!KANA_ONLY.test(x.r)) problems.push(`${where}: r must be kana and spaces only`);
      }
      if (seen.has(x.t)) problems.push(`${where}: repeats another line`);
      seen.add(x.t);
      if (x.checked === true) problems.push(`${where}: checked must stay false until a native speaker reviews it`);
      const out = { id: `talk:${lang}:${tp.id}:${i + 1}`, topic: tp.id, sort: i + 1, t: x.t, e: x.e, mr: x.mr, checked: false };
      if (x.r) out.r = x.r;
      if (x.dev) out.devOverride = x.dev;
      if (x.re != null) {
        if (!Number.isInteger(x.re) || x.re < 1 || x.re > tp.lines.length || x.re === i + 1) problems.push(`${where}: re must be the number of another line in ${tp.id}`);
        else out.re = `talk:${lang}:${tp.id}:${x.re}`;
      }
      out.dev = GC.devanagari(out, lang);
      if (!out.dev) problems.push(`${where}: no Devanagari`);
      return out;
    });
    return { id: tp?.id, title: tp?.title, lines };
  });
  if (problems.length) {
    console.error(`✗ ${problems.length} problem(s) in data/sentence-bank/${lang}-talk.yaml:\n  - ` + problems.join('\n  - '));
    process.exit(1);
  }
  const count = topics.reduce((n, tp) => n + tp.lines.length, 0);
  return {
    summary: `${count} everyday lines in ${topics.length} topic${topics.length === 1 ? '' : 's'}`,
    built: { language: lang, speaker: src.speaker, status: 'draft: awaiting native-speaker review', topics },
  };
}

if (!checkOnly) fs.writeFileSync(path.join(ROOT, 'js/catalyst-bank.js'),
  '// Generated by tools/build_sentence_bank.mjs from data/sentence-bank/*.yaml. Do not edit by hand.\n' +
  '// Fixed, hand-written practice sentences; all await native-speaker review.\n' +
  `(function(root){root.CatalystBank=${JSON.stringify(bundle)};if(typeof module!=='undefined')module.exports=root.CatalystBank;})(typeof window!=='undefined'?window:globalThis);\n`);
