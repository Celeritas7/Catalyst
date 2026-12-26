// Phase 7B: Work Japanese view in My sentence notebook (filter, search, paging).
// Pure helpers plus the compiled release. Read-only. Made-up data only.
const {test}=require('node:test'),assert=require('node:assert/strict');
require('../js/catalyst-notebook.js');
const n=globalThis.CatalystNotebook;
const {mount}=require('./app-fixture.cjs');
const note=(text,createdAt='2026-12-01T00:00:00Z')=>({text,createdAt,source:'user-entered'});
const entry=(id,original,notes=[],s=0)=>({id,original,lesson:'',meaning:'',meaningLanguage:'en',createdAt:new Date(Date.UTC(2026,11,1,0,0,s)).toISOString(),corrections:notes.map(t=>note(t))});

test('kind comes from the id prefix only',()=>{
  assert.equal(n.kind({id:'jcorr-phr-0001'}),'phrase');
  assert.equal(n.kind({id:'jcorr-msg-0001'}),'message');
  for(const id of ['jcorr-0001','JCORR-PHR-0001','x-jcorr-phr-1','3f1c']) assert.equal(n.kind({id}),'other');
});

test('search covers originals and notes, ignoring case and full-width forms',()=>{
  const e=entry('jcorr-phr-0001','テスト文を送ります',['自然な形: テスト文をお送りします\n例文: ABC資料を確認します']);
  assert.ok(n.matches(e,''));
  assert.ok(n.matches(e,'  '));
  assert.ok(n.matches(e,'送ります'));
  assert.ok(n.matches(e,'お送り'));
  assert.ok(n.matches(e,'ａｂｃ'),'full-width query finds half-width text');
  assert.ok(n.matches(e,'abc'),'lower case finds upper case');
  assert.ok(!n.matches(e,'会議'));
});

test('view filters by kind, counts within the search, and does not change entries',()=>{
  const entries=[entry('jcorr-phr-0001','会議の件',['自然な形: 会議の件につきまして']),entry('jcorr-phr-0002','資料を見ました'),
    entry('jcorr-msg-0001','明日の会議は休みます',['明日の会議は欠席いたします']),entry('own-1','今日は晴れです')];
  const before=JSON.stringify(entries);
  assert.deepEqual(n.view(entries).counts,{all:4,phrase:2,message:1,other:1});
  assert.deepEqual(n.view(entries,{kind:'phrase'}).entries.map(e=>e.id),['jcorr-phr-0001','jcorr-phr-0002']);
  assert.deepEqual(n.view(entries,{kind:'other'}).entries.map(e=>e.id),['own-1']);
  const searched=n.view(entries,{query:'会議'});
  assert.deepEqual(searched.counts,{all:2,phrase:1,message:1,other:0});
  assert.deepEqual(n.view(entries,{kind:'message',query:'会議'}).entries.map(e=>e.id),['jcorr-msg-0001']);
  assert.equal(JSON.stringify(entries),before);
});

// Compiled release
const jaKey='catalyst_notebook_v1:u1:ja',myKey='catalyst_notebook_v1:u1:my';
const japanese=()=>{
  const entries=[];
  for(let i=1;i<=70;i++)entries.push(entry('jcorr-phr-'+String(i).padStart(4,'0'),'テスト表現'+i,['自然な形: 見本の言い方'+i+'\n例文: 見本の例文です。'],i));
  for(let i=1;i<=5;i++)entries.push(entry('jcorr-msg-'+String(i).padStart(4,'0'),'見本のメッセージ'+i,['見本の書き直し'+i],100+i));
  entries.push(entry('own-1','自分で書いた文',[],200));
  return {version:1,entries};
};
const summaries=app=>[...app.w.document.querySelectorAll('details.activity-detail > summary')].map(s=>s.textContent).filter(t=>/^(テスト表現|見本のメッセージ|自分で書いた文|ရေ)/.test(t));
const search=(app,value)=>{const input=[...app.w.document.querySelectorAll('label')].find(l=>l.textContent.startsWith('Search originals and notes')).querySelector('input');
  Object.getOwnPropertyDescriptor(app.w.HTMLInputElement.prototype,'value').set.call(input,value);input.dispatchEvent(new app.w.Event('input',{bubbles:true}));};

test('Japanese notebook: chips, search and paging, with storage unchanged',async()=>{
  const stored=JSON.stringify(japanese());
  const app=await mount({storage:{[jaKey]:stored},setup:w=>{const s=JSON.parse(w.localStorage.getItem('catalyst_settings'));s.targetLanguage='ja';w.localStorage.setItem('catalyst_settings',JSON.stringify(s));}});
  try{
    app.click('◷My Learning');await app.wait(()=>app.has('Saved sentences (76)'));
    const requestsBefore=app.w.__qa.requests.length;
    for(const label of ['All (76)','Phrase fixes (70)','Messages (5)','Other (1)'])assert.ok(app.button(label));
    assert.equal(app.button('All (76)').getAttribute('aria-pressed'),'true');
    assert.equal(summaries(app).length,50,'first page only');
    app.click('Show 26 more (26 not shown)');await app.wait(()=>summaries(app).length===76);
    assert.equal(app.buttons('Show 26 more (26 not shown)').length,0);

    app.click('Messages (5)');await app.wait(()=>summaries(app).length===5);
    assert.ok(app.has('5 of 76 sentences'));
    assert.ok(summaries(app).every(t=>t.startsWith('見本のメッセージ')));
    app.click('Other (1)');await app.wait(()=>summaries(app).length===1);
    assert.deepEqual(summaries(app),['自分で書いた文']);

    app.click('Phrase fixes (70)');await app.wait(()=>summaries(app).length===50);
    search(app,'言い方7');// matches note text of 7 and 70
    await app.wait(()=>summaries(app).length===2);
    assert.ok(app.button('Phrase fixes (2)'));assert.ok(app.button('Messages (0)'));
    assert.ok(app.has('2 of 76 sentences'));
    search(app,'該当なし');await app.wait(()=>app.has('No sentences match.'));
    assert.equal(summaries(app).length,0);
    app.click('Clear search');await app.wait(()=>summaries(app).length===50);

    assert.equal(app.w.localStorage.getItem(jaKey),stored,'filtering and searching write nothing');
    assert.equal(app.w.__qa.requests.length,requestsBefore,'filtering, searching and paging make no requests');
    assert.deepEqual(app.errors,[]);
  }finally{app.w.close();}
});

test('notebook without work entries has search but no chips',async()=>{
  const stored=JSON.stringify({version:1,entries:[entry('a','ရေ သောက်တယ်',[],1),entry('b','ရေ ချိုးတယ်',[],2)]});
  const app=await mount({storage:{[myKey]:stored}});
  try{
    app.click('◷My Learning');await app.wait(()=>app.has('Saved sentences (2)'));
    assert.equal(app.buttons('All (2)').length,0);
    assert.equal(summaries(app).length,2);
    search(app,'သောက်');await app.wait(()=>summaries(app).length===1);
    assert.ok(app.has('1 of 2 sentences'));
    assert.equal(app.w.localStorage.getItem(myKey),stored);
  }finally{app.w.close();}
});
