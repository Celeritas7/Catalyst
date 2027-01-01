// Phase 7C: "Say it naturally" drill. Helpers, recovery, and the compiled release. Made-up data only.
const {test}=require('node:test'),assert=require('node:assert/strict');
require('../js/catalyst-review.js');
require('../js/catalyst-notebook.js');
require('../js/catalyst-drill.js');
require('../js/catalyst-preferences.js');
require('../js/catalyst-activity-progress.js');
require('../js/catalyst-safety.js');
const d=globalThis.CatalystDrill,safety=globalThis.CatalystSafety,DAY=86400000,T0=Date.UTC(2027,0,10);
const note=(text,createdAt='2026-12-01T00:00:00Z')=>({text,createdAt,source:'user-entered'});
const entry=(id,original,notes=[],s=0)=>({id,original,lesson:'',meaning:'',meaningLanguage:'en',createdAt:new Date(Date.UTC(2026,11,1,0,0,s)).toISOString(),corrections:notes.map(t=>typeof t==='string'?note(t):t)});
const sample='自然な形: 見本の言い方です\n言い換え: 見本A ／ 見本B\n例文: 見本の例文です。';

test('only phrase fixes with a note are drilled',()=>{
  const entries=[entry('jcorr-phr-0001','見本1',[sample]),entry('jcorr-phr-0002','見本2'),entry('jcorr-msg-0001','見本メッセージ',['見本の書き直し']),entry('own','自分の文',['メモ'])];
  assert.deepEqual(d.phrases(entries).map(e=>e.id),['jcorr-phr-0001']);
});

test('note lines are read with either colon; the newest note is used',()=>{
  const n=d.parseNote(sample);
  assert.equal(n.natural,'見本の言い方です');assert.deepEqual(n.alternatives,['見本A','見本B']);assert.equal(n.example,'見本の例文です。');assert.ok(n.labelled);
  const fw=d.parseNote('自然な形：見本C\n例文：見本の文');
  assert.equal(fw.natural,'見本C');assert.deepEqual(fw.alternatives,[]);
  const plain=d.parseNote('ラベルのない見本メモ');
  assert.equal(plain.labelled,false);assert.equal(plain.text,'ラベルのない見本メモ');
  const e=entry('jcorr-phr-0003','見本',[note('自然な形: 古い見本','2026-12-01T00:00:03Z'),note('自然な形: 新しい見本','2026-12-02T00:00:03Z')]);
  assert.equal(d.parseNote(d.latestNote(e)).natural,'新しい見本');
});

test('typed answers are compared, ignoring spaces, punctuation and width',()=>{
  const n=d.parseNote('自然な形: お見本の際に、\n言い換え: 見本ＡＢ / 見本の時');
  assert.equal(d.compare('',n),null);assert.equal(d.compare('   ',n),null);
  assert.deepEqual(d.compare(' お見本の 際に。',n),{result:'matches',label:'自然な形'});
  assert.deepEqual(d.compare('見本AB',n),{result:'matches',label:'言い換え'});
  assert.deepEqual(d.compare('見本の時！',n),{result:'matches',label:'言い換え'});
  assert.deepEqual(d.compare('別の見本',n),{result:'differs'});
  assert.deepEqual(d.compare('見本',d.parseNote('ラベルなし')),{result:'none'});
});

test('sets: due first (oldest due), then unseen, at most 10; early practice lists the rest',()=>{
  const entries=[];for(let i=1;i<=14;i++)entries.push(entry('jcorr-phr-'+String(i).padStart(4,'0'),'見本'+i,[sample],i));
  let data=d.empty();
  // 1 and 2 seen two days ago (due), 3 seen now (not due).
  data=d.mark(data,entries[0],true,T0-2*DAY);data=d.mark(data,entries[1],false,T0-3*DAY);data=d.mark(data,entries[2],true,T0);
  assert.deepEqual(d.counts(entries,data,T0),{total:14,due:2,unseen:11,later:1});
  const set=d.choose(entries,data,T0).map(e=>e.id);
  assert.equal(set.length,10);
  assert.deepEqual(set.slice(0,3),['jcorr-phr-0002','jcorr-phr-0001','jcorr-phr-0004']);
  assert.ok(!set.includes('jcorr-phr-0003'));
  assert.deepEqual(d.chooseEarly(entries,data,T0).map(e=>e.id),['jcorr-phr-0003']);
});

test('Good follows the Phase 4 gaps; Again brings it back tomorrow; records hold no phrase text',()=>{
  const e=entry('jcorr-phr-0001','秘密の見本文',['自然な形: 秘密の見本']);
  let data=d.empty(),now=T0;
  for(const gap of [1,3,7,14,30,30]){data=d.mark(data,e,true,now);assert.equal(data.items[e.id].dueAt,now+gap*DAY);now+=gap*DAY;}
  data=d.mark(data,e,false,now);
  assert.equal(data.items[e.id].dueAt,now+DAY);
  // Marking again the same day is not independent and does not advance.
  const again=d.mark(data,e,true,now+1000);
  assert.equal(again.items[e.id].streak,0);
  const raw=JSON.stringify(again);
  assert.ok(!raw.includes('秘密'),'no phrase text is stored');
  assert.deepEqual(d.parse(raw),again);
});

test('storage keys are per account and language; commit writes only the drill record',()=>{
  assert.equal(d.key('guest','ja'),'catalyst_drill_v1:guest:ja');
  assert.equal(d.key('u/1','ja'),'catalyst_drill_v1:u%2F1:ja');
  assert.throws(()=>d.key('loading','ja'));assert.throws(()=>d.key('u1','xx'));
  const store=new Map([['catalyst_notebook_v1:u1:ja','{"version":1,"entries":[]}']]);
  const storage={getItem:k=>store.has(k)?store.get(k):null,setItem:(k,v)=>store.set(k,v)};
  const e=entry('jcorr-phr-0001','見本',[sample]);
  d.commit(storage,'u1','ja',data=>d.mark(data,e,true,T0));
  assert.deepEqual([...store.keys()].sort(),['catalyst_drill_v1:u1:ja','catalyst_notebook_v1:u1:ja']);
  assert.equal(store.get('catalyst_notebook_v1:u1:ja'),'{"version":1,"entries":[]}');
  store.set('catalyst_drill_v1:u1:ja','{"version":2}');
  assert.throws(()=>d.commit(storage,'u1','ja',data=>data));
  assert.equal(store.get('catalyst_drill_v1:u1:ja'),'{"version":2}','damaged records are not overwritten');
});

test('recovery export includes drill progress and a restore merges it',()=>{
  const e=entry('jcorr-phr-0001','見本',[sample]),progress=JSON.stringify(d.mark(d.empty(),e,true,T0));
  const source=new Map([['catalyst_drill_v1:u1:ja',progress]]),mk=m=>({getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,v)});
  const file=safety.exportRecovery(mk(source),'u1',{device:false});
  assert.deepEqual(file.records.map(r=>[r.owner,r.type,r.language]),[['current','drill','ja']]);
  const target=new Map(),storage=mk(target);
  const plan=safety.planRecovery(storage,'u1',safety.parseRecovery(JSON.stringify(file),'u1'));
  assert.equal(plan.summary.drills,1);
  safety.commitRecovery(storage,plan);
  assert.equal(target.get('catalyst_drill_v1:u1:ja'),progress);
  // A conflicting device record keeps the device's items and retains the incoming copy.
  const other=JSON.stringify(d.mark(d.empty(),e,false,T0+DAY));
  const conflict=new Map([['catalyst_drill_v1:u1:ja',other]]),cs=mk(conflict);
  const p2=safety.planRecovery(cs,'u1',safety.parseRecovery(JSON.stringify(file),'u1'));
  safety.commitRecovery(cs,p2);
  assert.deepEqual(JSON.parse(conflict.get('catalyst_drill_v1:u1:ja')).items,JSON.parse(other).items);
  assert.equal(p2.summary.copies,1);
  const bad=JSON.parse(JSON.stringify(file));bad.records[0].type='drills';
  assert.throws(()=>safety.parseRecovery(JSON.stringify(bad),'u1'),/Invalid recovery record/);
});

// Compiled release
const {mount}=require('./app-fixture.cjs');
const jaNotebook='catalyst_notebook_v1:u1:ja',jaDrill='catalyst_drill_v1:u1:ja';
const notebook=()=>{const entries=[];
  for(let i=1;i<=12;i++)entries.push(entry('jcorr-phr-'+String(i).padStart(4,'0'),'見本表現'+i,['自然な形: 見本の言い方'+i+'\n言い換え: 見本別'+i+' / 見本他'+i+'\n例文: 見本の例文'+i+'です。'],i));
  entries.push(entry('jcorr-msg-0001','見本メッセージ',['見本の書き直し'],50));
  return {version:1,entries};};
const japanese=w=>{const s=JSON.parse(w.localStorage.getItem('catalyst_settings'));s.targetLanguage='ja';w.localStorage.setItem('catalyst_settings',JSON.stringify(s));};
const modeCard=app=>[...app.w.document.querySelectorAll('button.mode-card')].find(b=>b.textContent.includes('Say it naturally'));
const type=(app,value)=>{const input=app.w.document.querySelector('input[aria-label="Business form (optional)"]');
  Object.getOwnPropertyDescriptor(app.w.HTMLInputElement.prototype,'value').set.call(input,value);input.dispatchEvent(new app.w.Event('input',{bubbles:true}));};

test('Practice: a set of 10 with reveal, compare, Again/Good; notebook unchanged, no requests',async()=>{
  const stored=JSON.stringify(notebook());
  const app=await mount({storage:{[jaNotebook]:stored},setup:japanese});
  try{
    app.w.location.hash='practice';await app.wait(()=>app.has('Say it naturally'));
    const requestsBefore=app.w.__qa.requests.length;
    modeCard(app).click();
    await app.wait(()=>app.has('0 due · 12 not seen yet · 12 phrases'));
    app.click('Start a set of 10 →');await app.wait(()=>app.has('SAY IT NATURALLY · 1 / 10'));
    assert.ok(app.has('見本表現1'));
    type(app,' 見本の言い方1。');app.click('Reveal');
    await app.wait(()=>app.has('matches 自然な形'));
    assert.ok(app.has('見本別1 / 見本他1'));assert.ok(app.has('見本の例文1です。'));
    app.click('Good');await app.wait(()=>app.has('SAY IT NATURALLY · 2 / 10'));
    type(app,'違う見本');app.click('Reveal');await app.wait(()=>app.has('differs'));
    app.click('Again');
    for(let i=3;i<=10;i++){await app.wait(()=>app.has('SAY IT NATURALLY · '+i+' / 10'));app.click('Reveal');await app.wait(()=>app.buttons('Good').length===1);app.click('Good');}
    await app.wait(()=>app.has('9 Good · 1 Again'));
    const progress=JSON.parse(app.w.localStorage.getItem(jaDrill));
    assert.equal(Object.keys(progress.items).length,10);
    assert.equal(progress.items['jcorr-phr-0002'].mistake,true);
    assert.ok(!JSON.stringify(progress).includes('見本'),'no phrase or typed text in progress');
    assert.equal(app.w.localStorage.getItem(jaNotebook),stored,'notebook unchanged');
    assert.equal(app.w.__qa.requests.length,requestsBefore,'no requests');
    app.click('Next set');await app.wait(()=>app.has('SAY IT NATURALLY · 1 / 2'));
    assert.deepEqual(app.errors,[]);
  }finally{app.w.close();}
});

test('Practice: early practice is not recorded; other languages show no drill',async()=>{
  const nb=notebook();nb.entries=nb.entries.slice(0,2);
  let data=d.empty();for(const e of nb.entries)data=d.mark(data,e,true,Date.now());
  const progress=JSON.stringify(data);
  const app=await mount({storage:{[jaNotebook]:JSON.stringify(nb),[jaDrill]:progress},setup:japanese});
  try{
    app.w.location.hash='practice';await app.wait(()=>app.has('Say it naturally'));
    modeCard(app).click();
    await app.wait(()=>app.has('Nothing is due.'));
    app.click('Practise 2 early');await app.wait(()=>app.has('EARLY PRACTICE · 1 / 2'));
    app.click('Reveal');await app.wait(()=>app.buttons('Again').length===1);app.click('Again');
    await app.wait(()=>app.has('EARLY PRACTICE · 2 / 2'));
    assert.equal(app.w.localStorage.getItem(jaDrill),progress,'early marks are not saved');
  }finally{app.w.close();}
  const my=await mount({storage:{'catalyst_notebook_v1:u1:my':JSON.stringify(notebook())}});
  try{my.w.location.hash='practice';await my.wait(()=>my.has('Five quick questions'));assert.ok(!my.has('Say it naturally'));}finally{my.w.close();}
});
