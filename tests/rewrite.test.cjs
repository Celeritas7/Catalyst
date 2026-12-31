// Phase 7D: "Rewrite a work message". Helpers, latest-rewrite records, recovery, and the compiled release.
// Made-up data only.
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
const phrase=(n,natural)=>entry('jcorr-phr-'+String(n).padStart(4,'0'),'見本句'+n,['自然な形: '+natural+'\n例文: 見本の例文。'],n);
const message=(n,natural,original='見本メッセージ'+n)=>entry('jcorr-msg-'+String(n).padStart(4,'0'),original,[natural],100+n);
const mk=m=>({getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,v)});

test('only messages with a note are practised; sets hold 5, due first then unseen',()=>{
  const entries=[phrase(1,'見本の言い方'),entry('jcorr-msg-0099','メモなし'),entry('own','自分の文',['メモ'])];
  for(let i=1;i<=7;i++)entries.push(message(i,'見本の書き直し'+i));
  assert.deepEqual(d.messages(entries).map(e=>e.id),['jcorr-msg-0001','jcorr-msg-0002','jcorr-msg-0003','jcorr-msg-0004','jcorr-msg-0005','jcorr-msg-0006','jcorr-msg-0007']);
  assert.equal(d.MESSAGE_SET,5);
  const msgs=d.messages(entries);
  let data=d.empty();
  data=d.mark(data,msgs[2],true,T0-2*DAY);data=d.mark(data,msgs[4],true,T0);
  assert.deepEqual(d.messageCounts(entries,data,T0),{total:7,due:1,unseen:5,later:1});
  assert.deepEqual(d.chooseMessages(entries,data,T0).map(e=>e.id),['jcorr-msg-0003','jcorr-msg-0001','jcorr-msg-0002','jcorr-msg-0004','jcorr-msg-0006']);
  assert.deepEqual(d.chooseMessagesEarly(entries,data,T0).map(e=>e.id),['jcorr-msg-0005']);
  // Phrase-fix counts are unaffected by message marks in the shared drill record.
  assert.deepEqual(d.counts(entries,data,T0),{total:1,due:0,unseen:1,later:0});
});

test('phrases in the natural version are listed in order and ticked when the rewrite uses them',()=>{
  const entries=[phrase(1,'見本を拝見しました'),phrase(2,'お見本の際に'),phrase(3,'使われない見本'),phrase(4,'お見本の際に'),phrase(5,'の'),entry('jcorr-phr-0006','ラベルなし',['ラベルのないメモ'])];
  const natural='見本を拝見しました。恐れ入りますが、お見本の 際に ご返信ください。';
  assert.deepEqual(d.phrasesIn(natural,entries,'見本を拝見しました！明日までにお願いします。'),[
    {id:'jcorr-phr-0001',natural:'見本を拝見しました',inYours:true},
    {id:'jcorr-phr-0002',natural:'お見本の際に',inYours:false}]);
  assert.deepEqual(d.phrasesIn(natural,entries,'').map(f=>f.inYours),[false,false]);
  assert.deepEqual(d.phrasesIn('関係のない見本',entries,'見本'),[]);
});

test('highlight marks each phrase in the raw text, ignoring spaces, punctuation and width',()=>{
  const parts=d.highlight('ＡＢ見本、を拝見。その他',['AB見本を拝見','の']);
  assert.deepEqual(parts,[{text:'ＡＢ見本、を拝見',marked:true},{text:'。その他',marked:false}]);
  assert.equal(parts.map(p=>p.text).join(''),'ＡＢ見本、を拝見。その他');
  assert.deepEqual(d.highlight('見本',[]),[{text:'見本',marked:false}]);
  assert.deepEqual(d.highlight('',['見本']),[]);
});

test('latest rewrite: per account and language, only the newest is kept, blank keeps the old one',()=>{
  assert.equal(d.rewriteKey('guest','ja'),'catalyst_rewrite_v1:guest:ja');
  assert.equal(d.rewriteKey('u/1','ja'),'catalyst_rewrite_v1:u%2F1:ja');
  assert.throws(()=>d.rewriteKey('loading','ja'));assert.throws(()=>d.rewriteKey('u1','xx'));
  const e=message(1,'見本の書き直し');
  let data=d.keepRewrite(d.emptyRewrites(),e,'  最初の見本  ',T0);
  assert.deepEqual(data.items[e.id],{text:'最初の見本',savedAt:T0});
  data=d.keepRewrite(data,e,'二回目の見本',T0+DAY);
  assert.deepEqual(data,{version:1,items:{[e.id]:{text:'二回目の見本',savedAt:T0+DAY}}});
  assert.equal(d.keepRewrite(data,e,'   ',T0+2*DAY),data);
  assert.throws(()=>d.keepRewrite(data,e,'あ'.repeat(5001),T0),/5,000/);
  assert.deepEqual(d.parseRewrites(JSON.stringify(data)),data);
  for(const bad of ['{"version":2,"items":{}}','{"version":1,"items":[]}','{"version":1,"items":{},"extra":1}',
    '{"version":1,"items":{"a":{"text":"","savedAt":1}}}','{"version":1,"items":{"a":{"text":"x","savedAt":"1"}}}','{"version":1,"items":{"a":{"text":"x","savedAt":1,"more":1}}}'])
    assert.throws(()=>d.parseRewrites(bad),bad);
});

test('commitRewrite writes only its own record and never overwrites damaged data',()=>{
  const nb='{"version":1,"entries":[]}',store=new Map([['catalyst_notebook_v1:u1:ja',nb]]),storage=mk(store),e=message(1,'見本');
  d.commitRewrite(storage,'u1','ja',r=>d.keepRewrite(r,e,'見本の試し',T0));
  assert.deepEqual([...store.keys()].sort(),['catalyst_notebook_v1:u1:ja','catalyst_rewrite_v1:u1:ja']);
  assert.equal(store.get('catalyst_notebook_v1:u1:ja'),nb);
  store.set('catalyst_rewrite_v1:u1:ja','{"version":9}');
  assert.throws(()=>d.commitRewrite(storage,'u1','ja',r=>r));
  assert.equal(store.get('catalyst_rewrite_v1:u1:ja'),'{"version":9}');
});

test('recovery export includes rewrites; restore adds missing ones and keeps the device copy on conflict',()=>{
  const a=message(1,'見本'),b=message(2,'見本');
  const saved=JSON.stringify(d.keepRewrite(d.keepRewrite(d.emptyRewrites(),a,'見本A',T0),b,'見本B',T0));
  const file=safety.exportRecovery(mk(new Map([['catalyst_rewrite_v1:u1:ja',saved]])),'u1',{device:false});
  assert.deepEqual(file.records.map(r=>[r.owner,r.type,r.language]),[['current','rewrite','ja']]);
  const target=new Map(),storage=mk(target);
  const plan=safety.planRecovery(storage,'u1',safety.parseRecovery(JSON.stringify(file),'u1'));
  assert.equal(plan.summary.rewrites,2);
  safety.commitRecovery(storage,plan);
  assert.equal(target.get('catalyst_rewrite_v1:u1:ja'),saved);
  const device=JSON.stringify(d.keepRewrite(d.emptyRewrites(),a,'端末の見本',T0+DAY));
  const conflict=new Map([['catalyst_rewrite_v1:u1:ja',device]]),cs=mk(conflict);
  const p2=safety.planRecovery(cs,'u1',safety.parseRecovery(JSON.stringify(file),'u1'));
  safety.commitRecovery(cs,p2);
  const merged=JSON.parse(conflict.get('catalyst_rewrite_v1:u1:ja')).items;
  assert.equal(merged[a.id].text,'端末の見本');assert.equal(merged[b.id].text,'見本B');
  assert.equal(p2.summary.copies,1);
  const bad=JSON.parse(JSON.stringify(file));bad.records[0].raw='{"version":1,"items":{"x":{"text":"","savedAt":1}}}';
  const damaged=new Map(),ds=mk(damaged),p3=safety.planRecovery(ds,'u1',safety.parseRecovery(JSON.stringify(bad),'u1'));
  assert.equal(p3.summary.damaged,1);
});

// Compiled release
const {mount}=require('./app-fixture.cjs');
const jaNotebook='catalyst_notebook_v1:u1:ja',jaDrill='catalyst_drill_v1:u1:ja',jaRewrite='catalyst_rewrite_v1:u1:ja';
const notebook=()=>{const entries=[phrase(1,'見本を拝見しました'),phrase(2,'お見本の際に')];
  for(let i=1;i<=6;i++)entries.push(message(i,'見本を拝見しました。お見本の際にご返信ください'+i+'。','見本見た。返事して'+i));
  return {version:1,entries};};
const japanese=w=>{const s=JSON.parse(w.localStorage.getItem('catalyst_settings'));s.targetLanguage='ja';w.localStorage.setItem('catalyst_settings',JSON.stringify(s));};
const modeCard=(app,label)=>[...app.w.document.querySelectorAll('button.mode-card')].find(b=>b.textContent.includes(label));
const type=(app,value)=>{const area=app.w.document.querySelector('textarea[aria-label="Your business rewrite"]');
  Object.getOwnPropertyDescriptor(app.w.HTMLTextAreaElement.prototype,'value').set.call(area,value);area.dispatchEvent(new app.w.Event('input',{bubbles:true}));};

test('Practice: a set of 5 with rewrite, side-by-side reveal, phrase ticks and Again/Good; notebook unchanged, no requests',async()=>{
  const stored=JSON.stringify(notebook());
  const app=await mount({storage:{[jaNotebook]:stored},setup:japanese});
  try{
    app.w.location.hash='practice';await app.wait(()=>app.has('Rewrite a message'));
    assert.ok(app.has('Say it naturally'));
    const requestsBefore=app.w.__qa.requests.length;
    modeCard(app,'Rewrite a message').click();
    await app.wait(()=>app.has('0 due · 6 not seen yet · 6 messages'));
    app.click('Start a set of 5 →');await app.wait(()=>app.has('REWRITE · 1 / 5'));
    assert.ok(app.has('見本見た。返事して1'));
    type(app,'見本を拝見しました。返信ください。');app.click('Show the natural version');
    await app.wait(()=>app.has('Phrases in this message'));
    assert.ok(app.has('Natural version'));assert.ok(app.has('お見本の際にご返信ください1。'));
    assert.ok(app.has('in your rewrite'));assert.ok(app.has('not in your rewrite'));
    const marks=[...app.w.document.querySelectorAll('mark.rewrite-mark')].map(m=>m.textContent);
    assert.deepEqual(marks,['見本を拝見しました','見本を拝見しました','お見本の際に']);
    app.click('Good');await app.wait(()=>app.has('REWRITE · 2 / 5'));
    app.click('Show the natural version');await app.wait(()=>app.has('You didn’t write one this time.'));
    app.click('Again');
    for(let i=3;i<=5;i++){await app.wait(()=>app.has('REWRITE · '+i+' / 5'));app.click('Show the natural version');await app.wait(()=>app.buttons('Good').length===1);app.click('Good');}
    await app.wait(()=>app.has('4 Good · 1 Again'));
    const progress=JSON.parse(app.w.localStorage.getItem(jaDrill));
    assert.equal(Object.keys(progress.items).length,5);
    assert.equal(progress.items['jcorr-msg-0002'].mistake,true);
    assert.ok(!JSON.stringify(progress).includes('見本'),'no message text in drill progress');
    const rewrites=JSON.parse(app.w.localStorage.getItem(jaRewrite));
    assert.deepEqual(Object.keys(rewrites.items),['jcorr-msg-0001'],'a blank rewrite is not saved');
    assert.equal(rewrites.items['jcorr-msg-0001'].text,'見本を拝見しました。返信ください。');
    assert.equal(app.w.localStorage.getItem(jaNotebook),stored,'notebook unchanged');
    assert.equal(app.w.__qa.requests.length,requestsBefore,'no requests');
    app.click('Next set');await app.wait(()=>app.has('REWRITE · 1 / 1'));
    assert.deepEqual(app.errors,[]);
  }finally{app.w.close();}
});

test('Practice: last rewrite is shown; early practice keeps the rewrite but saves no marks; no card without messages',async()=>{
  const nb=notebook();nb.entries=nb.entries.slice(0,3);
  const msg=nb.entries[2],progress=JSON.stringify(d.mark(d.empty(),msg,true,Date.now()));
  const old=JSON.stringify(d.keepRewrite(d.emptyRewrites(),msg,'前回の見本の書き直し',Date.now()-3*DAY));
  const app=await mount({storage:{[jaNotebook]:JSON.stringify(nb),[jaDrill]:progress,[jaRewrite]:old},setup:japanese});
  try{
    app.w.location.hash='practice';await app.wait(()=>app.has('Rewrite a message'));
    modeCard(app,'Rewrite a message').click();
    await app.wait(()=>app.has('Nothing is due.'));
    app.click('Practise 1 early');await app.wait(()=>app.has('EARLY PRACTICE · 1 / 1'));
    assert.ok(app.has('Last time you wrote'));assert.ok(app.has('前回の見本の書き直し'));
    type(app,'新しい見本の書き直し');app.click('Show the natural version');
    await app.wait(()=>app.buttons('Again').length===1);app.click('Again');
    await app.wait(()=>app.has('Early practice: no dates were changed.'));
    assert.equal(app.w.localStorage.getItem(jaDrill),progress,'early marks are not saved');
    assert.equal(JSON.parse(app.w.localStorage.getItem(jaRewrite)).items[msg.id].text,'新しい見本の書き直し');
  }finally{app.w.close();}
  const phrasesOnly={version:1,entries:notebook().entries.slice(0,2)};
  const p=await mount({storage:{[jaNotebook]:JSON.stringify(phrasesOnly)},setup:japanese});
  try{p.w.location.hash='practice';await p.wait(()=>p.has('Say it naturally'));assert.ok(!p.has('Rewrite a message'));}finally{p.w.close();}
});
