// Catalyst: build the colour-matched words from data/word-matches/<lang>.yaml.
//   node tools/build_word_matches.mjs            (check and write js/catalyst-words.js)
//   node tools/build_word_matches.mjs --check    (check only, write nothing)
//   node tools/build_word_matches.mjs --review   (also print every sentence with its pieces marked)
// Each lesson example and practice sentence gets its pieces, the matching parts of its Marathi and
// English meanings, and the matching parts of its reading and Devanagari lines. The app colours a
// meaning only when it is exactly the text stored here, so content from Supabase stays safe.
// No network, model calls or database: everything is checked against the files in this repository.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const yaml = require('js-yaml');
const GC = require('../js/catalyst-scripts.js');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const checkOnly = args.includes('--check');
const review = args.includes('--review');
export const LANGS = ['ja', 'my'];

for (const [lang, file] of Object.entries(GC.FILES)) {
  const code = fs.readFileSync(path.join(ROOT, 'vendor/language-utils', `${file}.js`));
  GC.converters[lang] = (await import(`data:text/javascript;base64,${code.toString('base64')}`)).toDev;
}
await GC.loadAll();

const meaningsBox = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'js/catalyst-meanings.js'), 'utf8'), meaningsBox);
const Meanings = meaningsBox.window.CatalystMeanings;

// ---- every sentence the app shows for a language ----
function sentencesFor(lang) {
  const out = [];
  const grammar = yaml.load(fs.readFileSync(path.join(ROOT, 'data/grammar.yaml'), 'utf8'));
  for (const c of grammar) for (const x of c[lang]?.ex || []) {
    const h = x.h == null ? [] : Array.isArray(x.h) ? x.h : [x.h];
    const ex = { t: x.t, r: x.r, h, e: x.e, devOverride: x.dev };
    out.push({ where: `${c.id} example`, t: x.t, r: x.r, h, e: x.e, mr: Meanings.translate(x.e, 'mr'), dev: GC.devanagari(ex, lang), override: !!x.dev });
  }
  const bankFile = path.join(ROOT, `data/sentence-bank/${lang}.yaml`);
  if (fs.existsSync(bankFile)) {
    const bank = yaml.load(fs.readFileSync(bankFile, 'utf8'));
    for (const [cid, list] of Object.entries(bank.sentences || {})) for (const x of list) {
      const h = x.h == null ? [] : Array.isArray(x.h) ? x.h : [x.h];
      const ex = { t: x.t, r: x.r, h, devOverride: x.dev };
      out.push({ where: `${cid} practice`, t: x.t, r: x.r, h, e: x.e, mr: x.mr, dev: GC.devanagari(ex, lang), override: !!x.dev });
    }
  }
  return out;
}

// ---- text helpers ----
const GAP = { ja: /[、。？！?! ]/, my: /[\s။၊]/ };
const DEV_MARK = /[ऀ-ःऺ-ॏ॑-ॗॢॣ‌‍]/;
const DEV_LETTER = /[ऀ-ॿ‌‍]/;
const MY_MARK = /[ါ-ှၖ-ၙၞ-ၠၢ-ၤၧ-ၭၱ-ၴႂ-ႍႏႚ-ႝ]/;
const safeSplit = (s, i, mark, virama) => i <= 0 || i >= s.length || (!mark.test(s[i]) && !virama.test(s[i - 1]));

// first occurrences that do not overlap, the same way the app highlights the grammar part
function highlightRanges(text, parts) {
  const ranges = [];
  for (const p of parts) {
    if (!p) continue;
    let from = 0, i;
    while ((i = text.indexOf(p, from)) !== -1) {
      if (!ranges.some(r => i < r[1] && i + p.length > r[0])) { ranges.push([i, i + p.length]); break; }
      from = i + 1;
    }
  }
  return ranges;
}

function parsePieces(spec) {
  return String(spec).split(' ; ').map(raw => {
    const [head, mr = '', en = ''] = raw.split('|');
    let word = head.trim(), force = null;
    if (word.startsWith('!')) { force = true; word = word.slice(1); }
    else if (word.startsWith('-')) { force = false; word = word.slice(1); }
    let reading = null;
    const at = word.indexOf('@');
    if (at !== -1) { reading = word.slice(at + 1); word = word.slice(0, at); }
    const alts = s => s.trim() ? s.split('+').map(a => a.trim()).filter(Boolean) : [];
    return { word, reading, force, mr: alts(mr), en: alts(en) };
  });
}

// find one alternative in a meaning, avoiding ranges already used
function findAlt(text, alt, used, kind, prevEnds) {
  let a = alt, nth = 0, loose = kind === 'mr';
  const m = a.match(/#(\d+)$/);
  if (m) { nth = Number(m[1]); a = a.slice(0, -m[0].length); }
  if (a.startsWith('~')) { loose = true; a = a.slice(1); }
  const hay = kind === 'en' ? text.toLowerCase() : text, needle = kind === 'en' ? a.toLowerCase() : a;
  const word = kind === 'en' ? /[A-Za-z0-9]/ : DEV_LETTER;
  const all = [];
  for (let i = hay.indexOf(needle); i !== -1; i = hay.indexOf(needle, i + 1)) all.push(i);
  const free = i => !used.some(([s, e]) => i < e && i + needle.length > s);
  const bounded = i => (!word.test(needle[0]) || i === 0 || !word.test(text[i - 1])) &&
    (!word.test(needle[needle.length - 1]) || i + needle.length >= text.length || !word.test(text[i + needle.length]));
  if (nth) { const i = all[nth - 1]; return i !== undefined && free(i) ? [i, i + needle.length] : null; }
  const order = [all.filter(i => free(i) && bounded(i)), ...(kind === 'mr' ? [all.filter(i => free(i) && prevEnds.includes(i))] : []), ...(loose ? [all.filter(free)] : [])];
  for (const list of order) if (list.length) return [list[0], list[0] + needle.length];
  return null;
}

function segments(text, ranges) {
  const sorted = ranges.slice().sort((x, y) => x[0] - y[0]);
  const out = [];
  let at = 0;
  for (const [s, e, k] of sorted) { if (s > at) out.push([text.slice(at, s), null]); out.push([text.slice(s, e), k]); at = e; }
  if (at < text.length) out.push([text.slice(at), null]);
  return out;
}

const listWords = w => w.length === 1 ? w[0] : `${w.slice(0, -1).join(', ')} and ${w[w.length - 1]}`;

// ---- build one sentence ----
function buildOne(lang, s, spec, problems, warnings) {
  const at = `${lang} “${s.t}”`;
  const entry = typeof spec === 'string' ? { w: spec } : spec || {};
  if (!entry.w) { problems.push(`${at}: no pieces`); return null; }
  const pieces = parsePieces(entry.w);

  // pieces in the text, in order, with only spaces and punctuation between them
  let p = 0;
  for (const pc of pieces) {
    while (p < s.t.length && GAP[lang].test(s.t[p]) && !s.t.startsWith(pc.word, p)) p++;
    if (!pc.word || !s.t.startsWith(pc.word, p)) { problems.push(`${at}: piece “${pc.word}” is not next in the text (at “${s.t.slice(p)}”)`); return null; }
    pc.t = [p, p + pc.word.length];
    if (!safeSplit(s.t, p, MY_MARK, /္/) || !safeSplit(s.t, p + pc.word.length, MY_MARK, /္/)) problems.push(`${at}: piece “${pc.word}” splits a letter from its mark`);
    p += pc.word.length;
  }
  if (s.t.slice(p).split('').some(ch => !GAP[lang].test(ch))) { problems.push(`${at}: text left over after the pieces: “${s.t.slice(p)}”`); return null; }

  // Japanese reading: one token per piece, unless @kana splits a token
  if (lang === 'ja') {
    const tokens = [];
    for (let i = 0, start = 0; i <= s.r.length; i++) if (i === s.r.length || s.r[i] === ' ') { tokens.push([start, i]); start = i + 1; }
    let ti = 0, off = 0;
    for (const pc of pieces) {
      if (ti >= tokens.length) { problems.push(`${at}: more pieces than reading words`); return null; }
      const [ts, te] = tokens[ti], rest = s.r.slice(ts + off, te);
      if (pc.reading) {
        if (!rest.startsWith(pc.reading)) { problems.push(`${at}: reading “${pc.reading}” of “${pc.word}” is not next in the reading (at “${rest}”)`); return null; }
        pc.r = [ts + off, ts + off + pc.reading.length];
        off += pc.reading.length;
      } else { pc.r = [ts + off, te]; off = te - ts; }
      if (ts + off >= te) { ti++; off = 0; }
    }
    if (ti < tokens.length) { problems.push(`${at}: reading words left over: “${s.r.slice(tokens[ti][0])}”`); return null; }
  }

  // grammar pieces: inside the highlighted part, unless ! or - says otherwise
  const hr = highlightRanges(s.t, s.h);
  for (const pc of pieces) pc.grammar = pc.force ?? hr.some(([a, b]) => pc.t[0] >= a && pc.t[1] <= b);
  for (const [a, b] of hr) if (!pieces.some(pc => pc.grammar && ((pc.t[0] < b && pc.t[1] > a) || pc.word === s.t.slice(a, b)))) warnings.push(`${at}: grammar part “${s.t.slice(a, b)}” has no grammar piece`);

  // meanings
  const match = (text, kind) => {
    if (!text) return [];
    const used = [];
    for (const pc of pieces) {
      pc[kind + 'R'] = [];
      for (const alt of pc[kind]) {
        const prevEnds = pieces.slice(0, pieces.indexOf(pc)).flatMap(q => (q[kind + 'R'] || []).map(r => r[1]));
        const r = findAlt(text, alt, used, kind, prevEnds);
        if (!r) { problems.push(`${at}: “${alt}” for “${pc.word}” is not in the ${kind === 'mr' ? 'Marathi' : 'English'} meaning “${text}”`); continue; }
        if (kind === 'mr' && (!safeSplit(text, r[0], DEV_MARK, /्/) || !safeSplit(text, r[1], DEV_MARK, /्/))) problems.push(`${at}: Marathi “${alt}” splits a letter from its mark`);
        used.push(r); pc[kind + 'R'].push(r);
      }
    }
    return used;
  };
  if (!s.mr) problems.push(`${at}: no Marathi meaning to match`);
  match(s.mr, 'mr');
  match(s.e, 'en');

  // keys: G for the grammar word, 0, 1, 2… for each matched word (the app picks colour key % 5), n (grey) for the rest
  let next = 0;
  for (const pc of pieces) pc.key = pc.grammar ? 'G' : (pc.mrR.length || pc.enR.length) ? String(next++) : 'n';

  const out = {
    t: segments(s.t, pieces.map(pc => [...pc.t, pc.key])),
    mr: s.mr,
    m: segments(s.mr, pieces.flatMap(pc => pc.mrR.map(r => [...r, pc.key]))),
    en: s.e,
    n: segments(s.e, pieces.flatMap(pc => pc.enR.map(r => [...r, pc.key]))),
  };
  if (lang === 'ja') out.r = segments(s.r, pieces.map(pc => [...pc.r, pc.key]));

  // Devanagari: convert growing prefixes of the reading (ja) or text (my) so each piece gets its own part
  if (!s.override) {
    const src = lang === 'ja' ? s.r : s.t, conv = lang === 'ja' ? GC.kanaToDev : GC.converters.my;
    const ranges = pieces.map(pc => [...(lang === 'ja' ? pc.r : pc.t), pc.key]);
    const cuts = [...new Set([0, src.length, ...ranges.flatMap(r => [r[0], r[1]])])].sort((a, b) => a - b);
    const d = [];
    let prev = '', ok = true;
    for (let i = 1; i < cuts.length; i++) {
      const dev = conv(src.slice(0, cuts[i])) || '';
      if (!dev.startsWith(prev)) { ok = false; break; }
      const r = ranges.find(x => x[0] === cuts[i - 1] && x[1] === cuts[i]);
      if (dev.length > prev.length) d.push([dev.slice(prev.length), r ? r[2] : null]);
      prev = dev;
    }
    // spaces belong between pieces, not inside a coloured part
    const tidy = d.flatMap(([x, k]) => { if (k == null) return [[x, k]]; const m = x.match(/^(\s*)(.*?)(\s*)$/s); return [...(m[1] ? [[m[1], null]] : []), [m[2], k], ...(m[3] ? [[m[3], null]] : [])]; });
    if (ok && prev === s.dev) out.d = tidy;
    else warnings.push(`${at}: Devanagari line could not be split by piece; shown without colours`);
  }

  // note: the pieces with no Marathi word of their own
  const lonely = [...new Set(pieces.filter(pc => !pc.mrR.length).map(pc => pc.word))];
  if (entry.note) out.note = entry.note;
  else if (lonely.length) out.note = `${listWords(lonely)} ${lonely.length === 1 ? 'has no Marathi word of its own' : 'have no Marathi word of their own'} here.`;
  return out;
}

export function build() {
  const data = {}, problems = [], warnings = [], counts = {};
  for (const lang of LANGS) {
    const file = path.join(ROOT, `data/word-matches/${lang}.yaml`);
    const src = yaml.load(fs.readFileSync(file, 'utf8'));
    if (src.language !== lang) problems.push(`${lang}: language must be ${lang}`);
    const specs = src.sentences || {};
    const seen = new Set();
    counts[lang] = 0;
    for (const s of sentencesFor(lang)) {
      if (seen.has(s.t)) continue;
      seen.add(s.t);
      if (!(s.t in specs)) { problems.push(`${lang} “${s.t}” (${s.where}): no word matches yet`); continue; }
      const out = buildOne(lang, s, specs[s.t], problems, warnings);
      if (out) { data[`${lang}|${s.t}`] = out; counts[lang]++; }
    }
    for (const t of Object.keys(specs)) if (!seen.has(t)) problems.push(`${lang} “${t}”: not a lesson example or practice sentence`);
  }
  return { data, problems, warnings, counts };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const { data, problems, warnings, counts } = build();
  if (review) for (const [k, v] of Object.entries(data)) {
    const show = segs => segs.map(([x, key]) => key == null ? x : `[${x}|${key}]`).join('');
    console.log(`\n${k}\n  ${show(v.t)}${v.r ? `\n  ${show(v.r)}` : ''}${v.d ? `\n  ${show(v.d)}` : ''}\n  ${show(v.m)}\n  ${show(v.n)}${v.note ? `\n  note: ${v.note}` : ''}`);
  }
  for (const w of warnings) console.warn('! ' + w);
  if (problems.length) {
    console.error(`✗ ${problems.length} problem(s) in data/word-matches:\n  - ` + problems.join('\n  - '));
    process.exit(1);
  }
  const out = '// Generated by tools/build_word_matches.mjs from data/word-matches/*.yaml. Do not edit by hand.\n' +
    '// Colour-matched words for lesson examples and practice sentences; drafts awaiting native-speaker review.\n' +
    `(function(root){const data=${JSON.stringify(data)};\n` +
    "const api={data,lookup:(lang,text)=>Object.prototype.hasOwnProperty.call(data,lang+'|'+text)?data[lang+'|'+text]:null};\n" +
    "if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.CatalystWords=api;})(typeof window==='undefined'?globalThis:window);\n";
  const target = path.join(ROOT, 'js/catalyst-words.js');
  if (checkOnly) {
    const current = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : '';
    if (current !== out) { console.error('✗ js/catalyst-words.js is out of date. Run npm run build:words.'); process.exit(1); }
  } else fs.writeFileSync(target, out);
  console.log(`✓ word matches: ${Object.entries(counts).map(([l, n]) => `${l} ${n}`).join(', ')}${warnings.length ? ` (${warnings.length} warning(s))` : ''}${checkOnly ? '' : ' → js/catalyst-words.js'}`);
}
