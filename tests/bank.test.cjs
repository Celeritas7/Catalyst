// Fixed Burmese practice sentences: bundled, one set per lesson, drafts only.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const bank=require('../js/catalyst-bank.js');
assert(require('../tools/app_sources.cjs').includes('js/catalyst-bank.js'));
const src=fs.readFileSync(require('node:path').join(__dirname,'../data/grammar.yaml'),'utf8');
const conceptIds=[...src.matchAll(/^- id: ([a-z0-9_]+)/gm)].map(m=>m[1]);
assert.equal(bank.my.status,'draft');
for(const id of Object.keys(bank.my.concepts))assert(conceptIds.includes(id),'unknown concept '+id);
let total=0;
for(const [id,list] of Object.entries(bank.my.concepts)){
  assert(list.length>=3,id+' needs 3 sentences');
  for(const x of list){
    total++;
    assert(x.t&&x.e&&x.mr&&x.dev,x.id+' is incomplete');
    for(const part of x.h)assert(x.t.includes(part),x.id+' highlight');
  }
}
assert.equal(new Set(Object.values(bank.my.concepts).flat().map(x=>x.t)).size,total,'no repeated sentences');
console.log('bank: '+total+' Burmese sentences');
