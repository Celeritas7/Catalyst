// tools/check_notebook.cjs: names the failing entry, agrees with the app's own import check,
// warns about the agreed Phase 7 file rules, and never prints the writing. Made-up examples only.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { check } = require('../tools/check_notebook.cjs');
require('../js/catalyst-notebook.js');
const api = globalThis.CatalystNotebook;

const DAY = '2026-12-01';
const at = (n) => `${DAY}T00:00:${String(n).padStart(2, '0')}Z`;
const phrase = (n, wrote, natural, alt, example) => ({
  id: `jcorr-phr-${String(n).padStart(4, '0')}`, original: wrote, lesson: '', meaning: '', meaningLanguage: 'en', createdAt: at(n),
  corrections: [{ text: `自然な形: ${natural}\n${alt ? `言い換え: ${alt}\n` : ''}例文: ${example}`, createdAt: at(n), source: 'user-entered' }],
});
const message = (n, wrote, natural) => ({
  id: `jcorr-msg-${String(n).padStart(4, '0')}`, original: wrote, lesson: '', meaning: '', meaningLanguage: 'en', createdAt: at(n),
  corrections: [{ text: natural, createdAt: at(n), source: 'user-entered' }],
});
const sample = () => ({
  language: 'ja', version: 1, entries: [
    phrase(1, '見てください', 'ご確認ください', 'ご一読ください', '添付の資料をご確認ください。'),
    phrase(2, 'もう一回送ります', '再送いたします', '改めてお送りします', '先ほどのメールを再送いたします。'),
    phrase(3, '分かりました', '承知しました', '', '日程の件、承知しました。'),
    message(1, '〇〇さん\n図面、見ました。明日話せますか。', '〇〇さん\nお疲れ様です。図面を拝見しました。明日、少しお時間をいただけますでしょうか。'),
    message(2, '〇〇社の人から、納期は来週と言われました。', '〇〇社のご担当者様より、納期は来週とのことでした。'),
  ],
});
const raw = (data) => JSON.stringify(data);
const mutate = (fn) => { const d = sample(); fn(d); return raw(d); };
const appAccepts = (text, language = 'ja') => { try { api.parseImport(text, language); return true; } catch { return false; } };

test('a file that follows the rules passes with no warnings', () => {
  const r = check(raw(sample()), { language: 'ja' });
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.warnings, []);
  assert.equal(r.ok, true);
  assert.deepEqual(r.summary, { language: 'ja', entries: 5, phrase: 3, message: 2, other: 0, wouldAdd: 5 });
  assert.equal(check('\uFEFF' + raw(sample())).ok, true, 'a byte-order mark is accepted, as in the app');
});

test('the checker passes exactly the files the app accepts', () => {
  const cases = {
    'extra entry field': (d) => { d.entries[0].tags = ['business']; },
    'extra note field': (d) => { d.entries[0].corrections[0].kind = 'phrase'; },
    'extra top-level field': (d) => { d.exportedAt = at(0); },
    'note source': (d) => { d.entries[0].corrections[0].source = 'extraction'; },
    'note over 5,000': (d) => { d.entries[3].corrections[0].text = 'あ'.repeat(5001); },
    'note exactly 5,000': (d) => { d.entries[3].corrections[0].text = 'あ'.repeat(5000); },
    'original over 5,000': (d) => { d.entries[3].original = 'あ'.repeat(5001); },
    'blank note': (d) => { d.entries[0].corrections[0].text = ' \n '; },
    'blank original': (d) => { d.entries[0].original = '  '; },
    'lesson with capitals': (d) => { d.entries[0].lesson = 'Business JA'; },
    'lesson concept id': (d) => { d.entries[0].lesson = 'politeness'; },
    'lesson over 100': (d) => { d.entries[0].lesson = 'b'.repeat(101); },
    'meaning missing': (d) => { delete d.entries[0].meaning; },
    'meaning over 5,000': (d) => { d.entries[0].meaning = 'a'.repeat(5001); },
    'meaningLanguage missing': (d) => { delete d.entries[0].meaningLanguage; },
    'meaningLanguage bad': (d) => { d.entries[0].meaningLanguage = 'English'; },
    'createdAt not a date': (d) => { d.entries[0].createdAt = '2026/12/01 朝'; },
    'createdAt date only': (d) => { d.entries[0].createdAt = DAY; },
    'createdAt over 40': (d) => { d.entries[0].createdAt = '2026-12-01T00:00:00.0000000000000000000000Z'; },
    'note createdAt bad': (d) => { d.entries[0].corrections[0].createdAt = 'soon'; },
    'duplicate id': (d) => { d.entries[1].id = d.entries[0].id; },
    'id over 255': (d) => { d.entries[0].id = 'x'.repeat(256); },
    'id exactly 255': (d) => { d.entries[0].id = 'x'.repeat(255); },
    'activityId underscore': (d) => { d.entries[0].activityId = 'jcorr_phr'; },
    'activityId ok': (d) => { d.entries[0].activityId = 'jcorr-phr'; },
    'corrections not a list': (d) => { d.entries[0].corrections = 'note'; },
    'no corrections': (d) => { d.entries[0].corrections = []; },
    'entry not an object': (d) => { d.entries[0] = 'text'; },
    'note not an object': (d) => { d.entries[0].corrections[0] = 'text'; },
    'version 2': (d) => { d.version = 2; },
    'language missing': (d) => { delete d.language; },
    'entries not a list': (d) => { d.entries = {}; },
  };
  for (const [name, fn] of Object.entries(cases)) {
    const text = mutate(fn);
    assert.equal(check(text).ok, appAccepts(text, JSON.parse(text).language || 'ja'), name);
  }
  assert.equal(check('{', {}).ok, false);
  assert.equal(check('[]', {}).ok, false);
});

test('errors name the entry, the id and the field', () => {
  const r = check(mutate((d) => { d.entries[3].corrections[0].text = 'あ'.repeat(5001); d.entries[1].tags = []; }));
  assert.ok(r.errors.includes('entry 4 (jcorr-msg-0001) note 1: text is 5,001 characters (limit 5,000)'), r.errors.join('\n'));
  assert.ok(r.errors.some((e) => e.startsWith('entry 2 (jcorr-phr-0002): unsupported field "tags"')), r.errors.join('\n'));
  const dup = check(mutate((d) => { d.entries[2].id = d.entries[0].id; }));
  assert.ok(dup.errors.some((e) => e.includes('duplicate id (also entry 1)')));
  const lang = check(raw(sample()), { language: 'my' });
  assert.ok(lang.errors.some((e) => e.includes('language is "ja"')));
});

test('warnings for the agreed file rules', () => {
  const has = (r, text) => assert.ok(r.warnings.some((w) => w.includes(text)), `${text}\n${r.warnings.join('\n')}`);
  const okWithWarning = (fn, text) => { const r = check(mutate(fn)); assert.equal(r.ok, true); has(r, text); };
  okWithWarning((d) => { d.entries[1].createdAt = '2026-12-05T09:00:00Z'; d.entries[1].corrections[0].createdAt = d.entries[1].createdAt; },
    'createdAt should be the correction date + 2 s (2026-12-05T00:00:02Z)');
  okWithWarning((d) => { d.entries[0].corrections[0].createdAt = '2026-12-02T00:00:00Z'; }, 'should be the same as the entry');
  okWithWarning((d) => { d.entries[0].corrections[0].text = '承知しました'; }, 'no "自然な形:" line');
  okWithWarning((d) => { d.entries[4].corrections[0].text = '自然な形: 〜とのことでした'; }, 'without labels');
  okWithWarning((d) => { d.entries[0].lesson = 'politeness'; }, 'leave it empty');
  okWithWarning((d) => { d.entries[0].corrections.push({ ...d.entries[0].corrections[0], text: '補足' }); }, 'expected one correction note');
  // two entries the app would merge into one
  const twin = mutate((d) => { const e = { ...d.entries[2], id: 'jcorr-phr-0099' }; d.entries.push(e); });
  const r = check(twin);
  has(r, 'the app will merge them into one entry');
  assert.equal(api.merge({ version: 1, entries: [] }, api.parseImport(twin, 'ja')).data.entries.length, 5, 'the app really merges them');
  // full-width colons are fine; entries without jcorr ids get no generated-file warnings
  assert.deepEqual(check(mutate((d) => { d.entries[0].corrections[0].text = '自然な形：ご確認ください\n例文：資料をご確認ください。'; })).warnings, []);
  assert.deepEqual(check(mutate((d) => { d.entries.forEach((e, i) => { e.id = `entry-${i}`; e.createdAt = DAY; e.corrections[0].createdAt = DAY; }); })).warnings, []);
});

test('command line: exit codes, --strict, --json, and no writing in the output', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'catalyst-check-'));
  const file = (name, text) => { const p = path.join(dir, name); fs.writeFileSync(p, text); return p; };
  const run = (...args) => spawnSync(process.execPath, [path.join(__dirname, '..', 'tools', 'check_notebook.cjs'), ...args], { encoding: 'utf8' });
  try {
    const good = file('good.json', raw(sample()));
    const ok = run(good, '--language', 'ja');
    assert.equal(ok.status, 0, ok.stdout + ok.stderr);
    assert.match(ok.stdout, /5 entries \(3 phrase fixes, 2 messages, 0 other\)/);
    assert.match(ok.stdout, /would add 5 entries/);
    for (const e of sample().entries) {
      assert.ok(!ok.stdout.includes(e.original.split('\n')[0]), 'original text is not printed');
      assert.ok(!ok.stdout.includes(e.corrections[0].text.split('\n')[0]), 'note text is not printed');
    }
    const bad = run(file('bad.json', mutate((d) => { d.entries[0].corrections[0].source = 'x'; })));
    assert.equal(bad.status, 1);
    assert.match(bad.stdout, /✗ entry 1 \(jcorr-phr-0001\) note 1: source must be "user-entered"/);
    assert.match(bad.stdout, /would reject the whole file/);
    const warn = file('warn.json', mutate((d) => { d.entries[0].lesson = 'politeness'; }));
    assert.equal(run(warn).status, 0);
    assert.equal(run(warn, '--strict').status, 1);
    const json = JSON.parse(run(warn, '--json', '--strict').stdout);
    assert.equal(json.ok, false);
    assert.equal(json.importable, true);
    assert.equal(json.warnings.length, 1);
    assert.equal(run(path.join(dir, 'missing.json')).status, 2);
    assert.equal(run().status, 2);
    assert.equal(run(good, '--language').status, 2);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
