// Colour-matched words (js/catalyst-words.js): every Japanese and Burmese lesson example and practice sentence
// has word matches whose pieces rebuild the exact texts the app shows. Drafts awaiting native-speaker review.
const assert=require('node:assert/strict');
const path=require('node:path'),{spawnSync}=require('node:child_process');
const root=path.join(__dirname,'..');
globalThis.window=globalThis;
require('../js/catalyst-data.js');
require('../js/catalyst-meanings.js');
const bank=require('../js/catalyst-bank.js'),words=require('../js/catalyst-words.js');
assert(require('../tools/app_sources.cjs').includes('js/catalyst-words.js'));
const check=spawnSync(process.execPath,[path.join(root,'tools/build_word_matches.mjs'),'--check'],{encoding:'utf8'});
assert.equal(check.status,0,check.stderr);
assert.doesNotMatch(check.stderr,/!/,'no warnings');
const join=segs=>segs.map(s=>s[0]).join('');
const keys=new Set(['G','n']);
let total=0;
function verify(lang,t,mr,en){
  const w=words.lookup(lang,t);
  assert(w,`${lang} ${t}: word matches`);
  assert.equal(join(w.t),t);assert.equal(w.mr,mr,t+' Marathi');assert.equal(join(w.m),mr);
  assert.equal(w.en,en,t+' English');assert.equal(join(w.n),en);
  assert(w.t.some(s=>s[1]==='G'),t+' has a grammar word');
  for(const [,k] of [...w.t,...w.m,...w.n]) if(k!=null) assert(keys.has(k)||/^\d+$/.test(k),t+' key '+k);
  // Every colour in a meaning line also appears in the sentence, so a tap always has something to light.
  const inSentence=new Set(w.t.map(s=>s[1]));
  for(const [,k] of [...w.m,...w.n]) if(k!=null) assert(inSentence.has(k),t+' meaning colour '+k);
  if(w.r)assert.equal(join(w.r).length>0,true);
  total++;
}
for(const lang of ['ja','my']){
  for(const c of window.CATALYST_DATA.concepts) for(const ex of c.entries[lang]?.ex||[]) verify(lang,ex.t,window.CatalystMeanings.translate(ex.e,'mr'),ex.e);
  for(const list of Object.values(bank[lang].concepts)) for(const x of list) verify(lang,x.t,x.mr,x.e);
}
assert.equal(words.lookup('zh','我吃苹果。'),null);
assert(total>=246);
console.log(`Word matches verified for ${total} Japanese and Burmese sentences.`);
