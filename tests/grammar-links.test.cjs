// Phase 7E: links from work corrections to existing grammar lessons. Helpers and the compiled release.
// Made-up data only.
const {test}=require('node:test'),assert=require('node:assert/strict');
require('../js/catalyst-review.js');
require('../js/catalyst-notebook.js');
require('../js/catalyst-drill.js');
globalThis.window=globalThis;require('../js/catalyst-data.js');
const d=globalThis.CatalystDrill;
const note=(text,createdAt='2026-12-01T00:00:00Z')=>({text,createdAt,source:'user-entered'});
const entry=(id,original,notes=[],s=0)=>({id,original,lesson:'',meaning:'',meaningLanguage:'en',createdAt:new Date(Date.UTC(2026,11,1,0,0,s)).toISOString(),corrections:notes.map(t=>typeof t==='string'?note(t):t)});
const phrase=(n,natural,original='見本句'+n)=>entry('jcorr-phr-'+String(n).padStart(4,'0'),original,['自然な形: '+natural+'\n言い換え: 見本ません\n例文: 見本ので。'],n);
const message=(n,natural,original='見本メッセージ'+n)=>entry('jcorr-msg-'+String(n).padStart(4,'0'),original,[natural],100+n);

test('every pattern list points to an existing lesson and holds no short forms',()=>{
  const ids=new Set(globalThis.CATALYST_DATA.concepts.map(c=>c.id));
  for(const [id,list] of Object.entries(d.GRAMMAR_PATTERNS)){
    assert.ok(ids.has(id),id);assert.ok(list.length>0,id);
    for(const p of list)assert.ok([...p].length>=2,p);
  }
});

test('matches the natural form only, counts each pattern, and keeps notebook order',()=>{
  const entries=[
    message(1,'見本の件、確認いたします。ご都合はいかがでしょうか。','見本の件、確認します。都合どうですか'),
    phrase(2,'見本はいかがでしょうか','見本でしょうか'),
    phrase(3,'見本でございます'),
    entry('jcorr-phr-0004','見本いたします'),                     // no note: skipped
    entry('own-1','自分の見本でしょうか',['見本でしょうか']),           // not a work correction
    entry('jcorr-phr-0005','ラベルなし',['ラベルのない見本でしょうか']), // no labels: the whole note
    phrase(6,'関係のない見本','見本でしょうか')                      // only the original matches
  ];
  const links=d.grammarLinks(entries,'politeness');
  assert.equal(links.total,4);
  assert.deepEqual(links.items.map(x=>x.id),['jcorr-msg-0001','jcorr-phr-0002','jcorr-phr-0003','jcorr-phr-0005']);
  assert.deepEqual(links.patterns,[{pattern:'でしょうか',count:3},{pattern:'ございます',count:1},{pattern:'いたします',count:1}]);
  assert.deepEqual(links.items[0].patterns,['でしょうか','いたします']);
  assert.equal(links.items[1].text,'見本はいかがでしょうか');
  assert.equal(links.items[1].original,'見本でしょうか');
  assert.equal(links.items[3].text,'ラベルのない見本でしょうか');
  // 言い換え and 例文 lines are not matched.
  assert.equal(d.grammarLinks([phrase(7,'見本')],'negation').total,0);
  assert.deepEqual(d.grammarLinks(entries,'counters'),{total:0,patterns:[],items:[]});
  assert.deepEqual(d.grammarLinks([],'politeness'),{total:0,patterns:[],items:[]});
});

test('matching ignores width and spaces; one correction can appear in several lessons',()=>{
  const entries=[message(1,'見本が 少ない ので、 見本 でしょ うか。')];
  assert.equal(d.grammarLinks(entries,'because').total,1);
  assert.equal(d.grammarLinks(entries,'politeness').total,1);
});

test('long messages are shortened around the first match',()=>{
  const long='あ'.repeat(40)+'見本がありますので、'+'い'.repeat(40);
  const [item]=d.grammarLinks([message(1,long)],'because').items;
  assert.equal(item.text,'…'+'あ'.repeat(13)+'見本がありますので、'+'い'.repeat(29)+'…');
  assert.equal(item.shortened,true);
  assert.equal(d.grammarLinks([message(2,'短い見本ので')],'because').items[0].shortened,false);
  assert.equal(d.snippet('短い見本ので',['ので']),'短い見本ので');
});

// Compiled release
const {mount}=require('./app-fixture.cjs');
const jaNotebook='catalyst_notebook_v1:u1:ja';
const japanese=w=>{const s=JSON.parse(w.localStorage.getItem('catalyst_settings'));s.targetLanguage='ja';w.localStorage.setItem('catalyst_settings',JSON.stringify(s));};
const notebook=()=>{const entries=[phrase(1,'見本はいかがでしょうか','見本どうですか')];
  for(let i=2;i<=5;i++)entries.push(message(i,'見本の件で連絡いたします。'+'う'.repeat(60)+i));
  entries.push(entry('own-1','自分の見本でしょうか',['見本でしょうか']));
  return {version:1,entries};};

test('lesson page: work section on matching Japanese lessons only; read-only, no requests',async()=>{
  const stored=JSON.stringify(notebook());
  const app=await mount({storage:{[jaNotebook]:stored},setup:japanese});
  try{
    const requestsBefore=app.w.__qa.requests.length;
    app.w.location.hash='#politeness';await app.wait(()=>app.has('From your work messages'));
    assert.ok(app.has('5 of your corrections use this lesson\'s pattern.'));
    assert.ok(app.has('でしょうか · 1'));assert.ok(app.has('いたします · 4'));
    assert.ok(app.has('You wrote: 見本どうですか'));assert.ok(app.has('Natural version, shortened around the match'));
    assert.equal(app.w.document.querySelectorAll('.work-link-list li').length,3);
    const marks=[...app.w.document.querySelectorAll('.work-links mark')].map(m=>m.textContent);
    assert.deepEqual(marks,['でしょうか','いたします','いたします']);
    app.click('Show all 5');await app.wait(()=>app.w.document.querySelectorAll('.work-link-list li').length===5);
    assert.ok(!app.has('自分の見本でしょうか'),'own sentences are not listed');
    app.w.location.hash='#counters';await app.wait(()=>app.has('Counting'));
    assert.ok(!app.has('From your work messages'));
    assert.equal(app.w.localStorage.getItem(jaNotebook),stored,'notebook unchanged');
    assert.equal(app.w.__qa.requests.length,requestsBefore,'no requests');
    assert.deepEqual(app.errors,[]);
  }finally{app.w.close();}
  const other=await mount({storage:{'catalyst_notebook_v1:u1:my':stored}});
  try{other.w.location.hash='#politeness';await other.wait(()=>other.has('Politeness'));assert.ok(!other.has('From your work messages'));}finally{other.w.close();}
});
