#!/usr/bin/env node
// Check a notebook import file before choosing it in My Learning → My sentence notebook → Import / restore.
//
//   node tools/check_notebook.cjs <file.json> [--language ja] [--strict] [--json]
//
// The app rejects a whole file for one bad entry and does not say which one. This names the entry,
// the field and the reason. It then runs the app's own parseImport and merge (js/catalyst-notebook.js),
// so a file this passes is one the app accepts.
//
// Warnings do not stop an import but break the rules agreed for generated files (Phase 7,
// docs/PHASE7_WORK_JAPANESE.md): fixed dates, note labels, entries that would merge into one.
// --strict turns warnings into a failure. --json prints a machine-readable result.
//
// Exit codes: 0 = importable (warnings allowed unless --strict), 1 = errors (or warnings with --strict),
// 2 = the file could not be read or the arguments are wrong.
//
// Privacy: only entry numbers, ids, field names and lengths are printed, never the writing itself.
// The file is read locally; nothing is sent anywhere.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
require(path.join(__dirname, '..', 'js', 'catalyst-notebook.js'));
const api = globalThis.CatalystNotebook;

// The same limits as js/catalyst-notebook.js (tests keep the two in step).
const ENTRY_FIELDS = ['id', 'original', 'lesson', 'meaning', 'meaningLanguage', 'createdAt', 'corrections', 'activityId'];
const NOTE_FIELDS = ['text', 'createdAt', 'source'];
const TOP_FIELDS = ['language', 'version', 'entries'];
const MAX_ENTRIES = 10000, MAX_NOTES = 1000, MAX_TEXT = 5000;
const LANGUAGE = /^[a-z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/;
const JCORR = /^jcorr-(phr|msg)-(\d+)$/;
const LABEL = (name) => new RegExp(`^${name}\\s*[:：]`, 'm');   // ASCII or full-width colon

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const fmt = (n) => n.toLocaleString('en-US');
const describe = (v) => (v === undefined ? 'missing' : v === null ? 'null' : Array.isArray(v) ? 'a list' : typeof v);

function checkString(problems, where, field, value, { max, required = false, pattern, patternText }) {
  if (typeof value !== 'string') return problems.push(`${where}: ${field} must be text (it is ${describe(value)})`);
  if (required && !value.trim()) return problems.push(`${where}: ${field} is empty`);
  if (value.length > max) return problems.push(`${where}: ${field} is ${fmt(value.length)} characters (limit ${fmt(max)})`);
  if (pattern && !pattern.test(value)) problems.push(`${where}: ${field} ${patternText}`);
}
function checkDate(problems, where, field, value) {
  checkString(problems, where, field, value, { max: 40, required: true });
  if (typeof value === 'string' && value.trim() && value.length <= 40 && !Number.isFinite(Date.parse(value))) {
    problems.push(`${where}: ${field} is not a date (use an ISO time such as 2026-12-01T00:00:42Z)`);
  }
}
function unknownFields(problems, where, value, allowed) {
  const extra = Object.keys(value).filter((k) => !allowed.includes(k));
  if (extra.length) problems.push(`${where}: unsupported field${extra.length > 1 ? 's' : ''} ${extra.map((k) => `"${k}"`).join(', ')} (allowed: ${allowed.join(', ')})`);
}

// Entries the app treats as the same (it matches by these, not by id): js/catalyst-notebook.js identity().
const identity = (e) => JSON.stringify([e.original, e.lesson, e.meaning, e.meaningLanguage, e.createdAt, e.activityId || '']);

function check(raw, { language } = {}) {
  const errors = [], warnings = [];
  const result = { ok: false, errors, warnings, summary: null };
  if (typeof raw !== 'string') { errors.push('file: not text'); return result; }
  const bytes = Buffer.byteLength(raw, 'utf8');
  if (bytes > api.MAX_IMPORT_BYTES) errors.push(`file: ${fmt(bytes)} bytes (limit ${fmt(api.MAX_IMPORT_BYTES)}, 5 MB)`);
  let data;
  try { data = JSON.parse(raw.replace(/^\uFEFF/, '')); } catch (e) { errors.push(`file: not valid JSON (${e.message})`); return result; }
  if (!isObject(data)) { errors.push('file: the top level must be an object { language, version, entries }'); return result; }
  unknownFields(errors, 'file', data, TOP_FIELDS);
  if (data.version !== 1) errors.push(`file: version must be 1 (it is ${JSON.stringify(data.version)})`);
  if (typeof data.language !== 'string' || data.language.length > 35 || !LANGUAGE.test(data.language)) errors.push('file: language must be a language code such as "ja"');
  else if (language && data.language !== language) errors.push(`file: language is "${data.language}", but the notebook you will import into is "${language}"`);
  if (!Array.isArray(data.entries)) { errors.push('file: entries must be a list'); return result; }
  if (data.entries.length > MAX_ENTRIES) errors.push(`file: ${fmt(data.entries.length)} entries (limit ${fmt(MAX_ENTRIES)} per import)`);

  const ids = new Map(), same = new Map();
  const counts = { phrase: 0, message: 0, other: 0 };
  data.entries.forEach((e, i) => {
    const n = i + 1;
    const where = `entry ${n}${isObject(e) && typeof e.id === 'string' && e.id ? ` (${e.id.slice(0, 80)})` : ''}`;
    if (!isObject(e)) return errors.push(`entry ${n}: must be an object`);
    unknownFields(errors, where, e, ENTRY_FIELDS);
    checkString(errors, where, 'id', e.id, { max: 255, required: true });
    checkString(errors, where, 'original', e.original, { max: MAX_TEXT, required: true });
    checkString(errors, where, 'lesson', e.lesson, { max: 100, pattern: /^[a-z0-9_-]*$/, patternText: 'may only use a-z, 0-9, _ and - (use "" for none)' });
    checkString(errors, where, 'meaning', e.meaning, { max: MAX_TEXT });
    if (typeof e.meaningLanguage !== 'string' || e.meaningLanguage.length > 35 || !LANGUAGE.test(e.meaningLanguage)) errors.push(`${where}: meaningLanguage must be a language code such as "en"`);
    checkDate(errors, where, 'createdAt', e.createdAt);
    if (e.activityId !== undefined) checkString(errors, where, 'activityId', e.activityId, { max: 100, required: true, pattern: /^[a-z0-9-]+$/, patternText: 'may only use a-z, 0-9 and -' });
    if (typeof e.id === 'string' && e.id.trim()) {
      if (ids.has(e.id)) errors.push(`${where}: duplicate id (also entry ${ids.get(e.id)})`);
      else ids.set(e.id, n);
    }
    if (!Array.isArray(e.corrections)) errors.push(`${where}: corrections must be a list (it is ${describe(e.corrections)})`);
    else {
      if (e.corrections.length > MAX_NOTES) errors.push(`${where}: ${fmt(e.corrections.length)} correction notes (limit ${fmt(MAX_NOTES)})`);
      e.corrections.forEach((c, j) => {
        const at = `${where} note ${j + 1}`;
        if (!isObject(c)) return errors.push(`${at}: must be an object`);
        unknownFields(errors, at, c, NOTE_FIELDS);
        checkString(errors, at, 'text', c.text, { max: MAX_TEXT, required: true });
        checkDate(errors, at, 'createdAt', c.createdAt);
        if (c.source !== 'user-entered') errors.push(`${at}: source must be "user-entered" (it is ${JSON.stringify(c.source)})`);
      });
    }

    // ---- agreed rules for generated work-Japanese files (warnings) ----
    const key = identity(e);
    if (same.has(key)) warnings.push(`${where}: same original, lesson, meaning and createdAt as entry ${same.get(key)}; the app will merge them into one entry. Give each entry its own createdAt.`);
    else same.set(key, n);
    const m = typeof e.id === 'string' && e.id.match(JCORR);
    if (!m) { counts.other++; return; }
    counts[m[1] === 'phr' ? 'phrase' : 'message']++;
    const seconds = Number(m[2]), t = Date.parse(e.createdAt);
    if (Number.isFinite(t)) {
      const ofDay = Math.round((t % 86400000) / 1000);
      if (seconds >= 86400) warnings.push(`${where}: id number ${seconds} is too large for "correction date + N seconds" (keep it under 86,400)`);
      else if (ofDay !== seconds) {
        const want = new Date(t - (t % 86400000) + seconds * 1000).toISOString().replace('.000Z', 'Z');
        warnings.push(`${where}: createdAt should be the correction date + ${seconds} s (${want}), from the id number`);
      }
    }
    if (Array.isArray(e.corrections)) {
      if (e.corrections.length !== 1) warnings.push(`${where}: expected one correction note (it has ${e.corrections.length})`);
      e.corrections.forEach((c, j) => {
        if (!isObject(c) || typeof c.text !== 'string') return;
        const at = `${where} note ${j + 1}`;
        if (c.createdAt !== e.createdAt) warnings.push(`${at}: createdAt should be the same as the entry's, so a rebuild cannot add the note twice`);
        if (m[1] === 'phr') {
          for (const label of ['自然な形', '例文']) if (!LABEL(label).test(c.text)) warnings.push(`${at}: no "${label}:" line (phrase fixes use 自然な形: / 言い換え: / 例文:)`);
        } else if (LABEL('自然な形').test(c.text)) {
          warnings.push(`${at}: a message note should be the natural rewrite only, without labels`);
        }
      });
    }
    if (e.lesson) warnings.push(`${where}: lesson is "${String(e.lesson).slice(0, 100)}"; generated entries leave it empty unless you decided otherwise (it cannot be changed after import without a copy)`);
  });
  result.summary = { language: data.language, entries: data.entries.length, ...counts };

  // The app's own check. If it disagrees with the rules above, report it: never pass a file the app rejects.
  if (!errors.length) {
    try {
      const backup = api.parseImport(raw, language || data.language);
      const first = api.merge({ version: 1, entries: [] }, backup);
      const again = api.merge(first.data, backup);
      result.summary.wouldAdd = first.summary.added;
      if (again.summary.added || again.summary.notesAdded) errors.push('file: importing it twice would add entries again (please report this; it should not happen)');
    } catch (e) {
      errors.push(`file: Catalyst rejected it: ${e.message} (the checker's rules are out of date; please report this)`);
    }
  }
  result.ok = !errors.length;
  return result;
}

function main(argv) {
  const args = argv.slice(2), opts = { strict: false, json: false, language: undefined };
  let file;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--strict') opts.strict = true;
    else if (a === '--json') opts.json = true;
    else if (a === '--language') opts.language = args[++i];
    else if (a === '-h' || a === '--help') file = null;
    else if (!a.startsWith('-') && file === undefined) file = a;
    else { file = null; break; }
  }
  if (!file || (args.includes('--language') && !opts.language)) {
    console.error('Usage: node tools/check_notebook.cjs <file.json> [--language ja] [--strict] [--json]');
    return 2;
  }
  let raw;
  try { raw = fs.readFileSync(file, 'utf8'); } catch (e) { console.error(`Cannot read ${file}: ${e.message}`); return 2; }
  const r = check(raw, opts);
  const failed = !r.ok || (opts.strict && r.warnings.length > 0);
  if (opts.json) {
    console.log(JSON.stringify({ ...r, ok: !failed, importable: r.ok }, null, 2));
    return failed ? 1 : 0;
  }
  const s = r.summary;
  console.log(`${path.basename(file)}: ${s ? `${fmt(s.entries)} entries (${s.phrase} phrase fixes, ${s.message} messages, ${s.other} other), language ${s.language}` : 'unreadable'}`);
  for (const e of r.errors) console.log(`✗ ${e}`);
  for (const w of r.warnings) console.log(`⚠ ${w}`);
  const tally = `${r.errors.length} error${r.errors.length === 1 ? '' : 's'}, ${r.warnings.length} warning${r.warnings.length === 1 ? '' : 's'}`;
  if (!r.ok) console.log(`Result: ${tally}. Catalyst would reject the whole file: fix the errors first.`);
  else if (failed) console.log(`Result: ${tally}. Importable, but --strict fails on the warnings.`);
  else console.log(`Result: ${tally}. Catalyst accepts this file and would add ${fmt(s.wouldAdd)} entries to an empty notebook; importing it again adds nothing.`);
  return failed ? 1 : 0;
}

if (require.main === module) process.exitCode = main(process.argv);
module.exports = { check, main };
