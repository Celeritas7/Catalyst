// Fixed practice sentences (Burmese and Japanese): bundled, one set per lesson, drafts only.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const bank=require('../js/catalyst-bank.js');
const scripts=require('../js/catalyst-scripts.js');
assert(require('../tools/app_sources.cjs').includes('js/catalyst-bank.js'));
const src=fs.readFileSync(require('node:path').join(__dirname,'../data/grammar.yaml'),'utf8');
const conceptIds=[...src.matchAll(/^- id: ([a-z0-9_]+)/gm)].map(m=>m[1]);
assert.deepEqual(Object.keys(bank).sort(),['ja','my']);
for(const lang of ['my','ja']){
  const set=bank[lang];
  assert.equal(set.status,'draft');
  for(const id of Object.keys(set.concepts))assert(conceptIds.includes(id),'unknown concept '+id);
  assert.deepEqual(Object.keys(set.concepts).sort(),[...conceptIds].sort(),lang+' covers every lesson');
  let total=0;
  for(const [id,list] of Object.entries(set.concepts)){
    assert(list.length>=3,id+' needs 3 sentences');
    for(const x of list){
      total++;
      assert(x.t&&x.e&&x.mr&&x.dev,x.id+' is incomplete');
      for(const part of x.h)assert(x.t.includes(part),x.id+' highlight');
      if(lang==='ja'){
        assert.match(x.r,/^[ぁ-ゖァ-ヺー ]+$/,x.id+' needs a kana reading');
        assert.doesNotMatch(x.dev,/[a-zA-Z぀-ヿ]/,x.id+' Devanagari has no leftover kana');
      }
    }
  }
  assert.equal(new Set(Object.values(set.concepts).flat().map(x=>x.t)).size,total,'no repeated sentences');
  console.log('bank: '+total+' '+lang+' sentences');
}
// The Japanese Devanagari line comes from the reading, the same way the lessons do it.
const first=bank.ja.concepts.verb_final[0];
assert.equal(scripts.devanagari({r:first.r},'ja'),first.dev);
