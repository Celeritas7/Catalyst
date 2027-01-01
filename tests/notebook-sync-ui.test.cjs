// Phase 8C: "Keep my notebook in my account" in My sentence notebook, on the compiled
// release with a mock account table. No real account or network. Made-up data only.
const {test}=require('node:test'),assert=require('node:assert/strict');
const {mount}=require('./app-fixture.cjs');
const key='catalyst_notebook_v1:u1:my',pref='catalyst_notebook_sync_v1:u1';
const note=(text,createdAt)=>({text,createdAt,source:'user-entered'});
const saved={version:1,entries:[{id:'first',original:'ရေ သောက်တယ်',meaning:'',meaningLanguage:'mr',lesson:'',createdAt:'2026-12-01T00:00:01Z',corrections:[note('ရေ သောက်ပါတယ်',  '2026-12-01T00:00:01Z')]}]};

// In-memory stand-in for public.catalyst_notebook_entries: own rows only, append-only notes.
function accountTable(w){
  const rows=[],calls=[];
  const from=w.__mockDb.from.bind(w.__mockDb);
  w.__mockDb.from=table=>{
    if(table!=='catalyst_notebook_entries')return from(table);
    const filters=[];let op='select',payload,start=0,end=Infinity,ret=false;
    const mine=()=>rows.filter(r=>r.user_id===w.__qa.user&&filters.every(f=>f(r)));
    const exec=()=>{
      calls.push(op);
      if(w.__qa.accountError)return {data:null,error:{message:'test account failure'}};
      if(op==='select')return {data:structuredClone(mine().sort((a,b)=>a.entry_id<b.entry_id?-1:1).slice(start,end+1)),error:null};
      if(op==='insert'){for(const r of payload){if(rows.some(x=>x.user_id===w.__qa.user&&x.language===r.language&&x.entry_id===r.entry_id))return {data:null,error:{code:'23505',message:'duplicate'}};}
        rows.push(...payload.map(r=>({activity_id:null,...structuredClone(r),user_id:w.__qa.user})));return {data:null,error:null};}
      if(op==='update'){const hit=mine();for(const r of hit){if(r.corrections.some(c=>!payload.corrections.some(n=>JSON.stringify(n)===JSON.stringify(c))))return {data:null,error:{code:'23514',message:'only added'}};r.corrections=structuredClone(payload.corrections);}
        return {data:ret?hit.map(r=>({entry_id:r.entry_id})):null,error:null};}
      if(op==='delete'){for(const r of mine())rows.splice(rows.indexOf(r),1);return {data:null,error:null};}
    };
    const q={select(){if(op==='select')op='select';else ret=true;return q;},eq(k,v){filters.push(r=>r[k]===v);return q;},order(){return q;},range(a,b){start=a;end=b;return q;},
      insert(r){op='insert';payload=r;return q;},update(v){op='update';payload=v;return q;},delete(){op='delete';return q;},
      then(ok,ko){return Promise.resolve(exec()).then(ok,ko);}};
    return q;
  };
  return {rows,calls};
}
const checkbox=app=>[...app.w.document.querySelectorAll('label')].find(l=>l.textContent==='Keep my Burmese notebook in my account')?.querySelector('input');
const entriesOf=app=>JSON.parse(app.w.localStorage.getItem(key)).entries;
async function open(app,count){app.click('Notebook');await app.wait(()=>app.has(`Saved sentences (${count})`));}

test('signed in, sync is on by default: uploads, saves sync, other devices\' entries arrive, removal keeps the device notebook',async()=>{
  let table;
  const app=await mount({storage:{[key]:JSON.stringify(saved)},setup:w=>{table=accountTable(w);}});
  try{
    await open(app,1);
    assert.ok(app.has('Keep my notebook in my account'));
    assert.equal(checkbox(app).checked,true);
    await app.wait(()=>app.has('In your account: 1 sentence.'));
    assert.equal(app.w.localStorage.getItem(pref),null,'no tick needed and nothing stored');
    assert.ok(app.has('saved on this device and in your account'));
    assert.deepEqual(table.rows.map(r=>[r.user_id,r.language,r.entry_id,r.original]),[['u1','my','first','ရေ သောက်တယ်']]);
    assert.deepEqual(table.rows[0].corrections,saved.entries[0].corrections);

    // a new sentence is uploaded after saving
    const area=[...app.w.document.querySelectorAll('label')].find(l=>l.textContent.startsWith('My original sentence')).querySelector('textarea');
    const setter=Object.getOwnPropertyDescriptor(app.w.HTMLTextAreaElement.prototype,'value').set;
    setter.call(area,'ထမင်း စားတယ်');area.dispatchEvent(new app.w.Event('input',{bubbles:true}));
    await app.wait(()=>!app.button('Save original sentence').disabled);
    app.click('Save original sentence');
    await app.wait(()=>table.rows.length===2&&app.has('In your account: 2 sentences.'));

    // another device added a sentence and a note
    table.rows.push({user_id:'u1',language:'my',entry_id:'ipad-1',original:'ကော်ဖီ သောက်မယ်',lesson:'',meaning:'',meaning_language:'mr',created_at:'2026-12-02T00:00:00Z',activity_id:null,corrections:[]});
    table.rows[0].corrections.push(note('iPad note','2026-12-02T00:00:01Z'));
    app.click('Sync now');
    await app.wait(()=>app.has('Saved sentences (3)'));
    assert.ok(app.has('downloaded 1 sentence and 1 note'));
    assert.ok(entriesOf(app).find(e=>e.id==='first').corrections.some(c=>c.text==='iPad note'));
    assert.equal(entriesOf(app).find(e=>e.id==='first').original,'ရေ သောက်တယ်');

    // removal: confirm, account copy gone, device notebook unchanged, sync off
    const before=app.w.localStorage.getItem(key);
    app.click('Remove my notebook from my account');
    await app.wait(()=>app.has('Remove the Burmese notebook from your account?'));
    app.click('Keep it');await app.wait(()=>app.buttons('Remove my notebook from my account').length===1);
    assert.equal(table.rows.length,3);
    app.click('Remove my notebook from my account');await app.wait(()=>app.buttons('Remove the account copy').length===1);
    app.click('Remove the account copy');
    await app.wait(()=>app.has('Removed the Burmese notebook from your account.'));
    assert.equal(table.rows.length,0);
    assert.equal(app.w.localStorage.getItem(key),before);
    assert.equal(app.w.localStorage.getItem(pref),'off');
    assert.equal(checkbox(app).checked,false);
    assert.deepEqual(app.errors,[]);
  }finally{app.dom.window.close();}
});

test('a device where sync was turned off stays off with no requests; ticking turns it back on',async()=>{
  let table;
  const app=await mount({storage:{[key]:JSON.stringify(saved),[pref]:'off'},setup:w=>{table=accountTable(w);}});
  try{
    await open(app,1);
    assert.equal(checkbox(app).checked,false);
    assert.ok(app.has('Account notebook · saved on this device only.'));
    await new Promise(r=>setTimeout(r,50));
    assert.deepEqual(table.calls,[],'nothing is read or sent while sync is off');
    checkbox(app).click();
    await app.wait(()=>app.has('In your account: 1 sentence.'));
    assert.equal(app.w.localStorage.getItem(pref),'on');
    assert.equal(table.rows.length,1);
    assert.deepEqual(app.errors,[]);
  }finally{app.dom.window.close();}
});

test('failures are reported and lose nothing; turning sync off stops it',async()=>{
  let table;
  const app=await mount({storage:{[key]:JSON.stringify(saved),[pref]:'on'},setup:w=>{table=accountTable(w);w.__qa.accountError=true;}});
  try{
    await open(app,1);
    await app.wait(()=>app.has('Could not read the notebook in your account: test account failure'));
    assert.ok(app.has('Nothing on this device was lost.'));
    assert.deepEqual(entriesOf(app),saved.entries);
    app.w.__qa.accountError=false;app.click('Sync now');
    await app.wait(()=>app.has('In your account: 1 sentence.'));
    checkbox(app).click();
    await app.wait(()=>app.has('Sync is off on this device.'));
    assert.equal(app.w.localStorage.getItem(pref),'off');
    const calls=table.calls.length;
    app.w.dispatchEvent(new app.w.Event('online'));await new Promise(r=>setTimeout(r,50));
    assert.equal(table.calls.length,calls,'no sync while off');
    assert.equal(app.buttons('Sync now').length,0);
    assert.deepEqual(app.errors,[]);
  }finally{app.dom.window.close();}
});

test('guest notebooks are never uploaded',async()=>{
  let table;
  const guestKey='catalyst_notebook_v1:guest:my';
  const app=await mount({storage:{[guestKey]:JSON.stringify(saved),[pref]:'on'},setup:w=>{table=accountTable(w);}});
  try{
    app.w.__changeUser(null);
    await new Promise(r=>setTimeout(r,50));
    table.calls.length=0; // the signed-in account synced in the background before signing out
    await open(app,1);
    await app.wait(()=>app.has('Guest notebooks stay on this device.'));
    assert.equal(checkbox(app),undefined);
    assert.deepEqual(table.calls,[]);
    assert.deepEqual(app.errors,[]);
  }finally{app.dom.window.close();}
});

test('offline: nothing is sent; sync resumes when the connection returns',async()=>{
  let table,onLine=true;
  const app=await mount({storage:{[key]:JSON.stringify(saved)},setup:w=>{table=accountTable(w);Object.defineProperty(w.navigator,'onLine',{get:()=>onLine});}});
  try{
    await open(app,1);
    await app.wait(()=>app.has('In your account: 1 sentence.'));
    onLine=false;app.w.dispatchEvent(new app.w.Event('offline'));
    const calls=table.calls.length;
    table.rows.push({user_id:'u1',language:'my',entry_id:'ipad-2',original:'စာ ဖတ်မယ်',lesson:'',meaning:'',meaning_language:'mr',created_at:'2026-12-03T00:00:00Z',activity_id:null,corrections:[]});
    await new Promise(r=>setTimeout(r,100));
    assert.equal(table.calls.length,calls,'no requests while offline');
    assert.equal(entriesOf(app).length,1,'device notebook kept');
    onLine=true;app.w.dispatchEvent(new app.w.Event('online'));
    await app.wait(()=>entriesOf(app).length===2);
    if(!app.has('Saved sentences (2)')){app.click('Notebook');}
    await app.wait(()=>app.has('Saved sentences (2)'));
    assert.deepEqual(app.errors,[]);
  }finally{app.dom.window.close();}
});

// Sync on sign-in from any screen: a new device gets the notebook before My sentence notebook is opened.
const accountRow=(id,original,language='my',corrections=[])=>({user_id:'u1',language,entry_id:id,original,lesson:'',meaning:'',meaning_language:'mr',created_at:'2026-12-02T00:00:00Z',activity_id:null,corrections});

test('signed in on a new device: the account notebook arrives without opening the notebook',async()=>{
  let table;
  const app=await mount({setup:w=>{table=accountTable(w);table.rows.push(accountRow('ipad-1','ကော်ဖီ သောက်မယ်'));}});
  try{
    await app.wait(()=>{try{return entriesOf(app).length===1;}catch(e){return false;}});
    assert.ok(!app.has('Saved sentences'),'the notebook screen was never opened');
    assert.equal(entriesOf(app)[0].original,'ကော်ဖီ သောက်မယ်');
    assert.equal(app.w.localStorage.getItem(pref),null);
    await open(app,1);
    await app.wait(()=>app.has('In your account: 1 sentence.'));
    assert.deepEqual(app.errors,[]);
  }finally{app.dom.window.close();}
});

test('a device turned off, or a guest, is not synced in the background',async()=>{
  let table;
  const app=await mount({storage:{[pref]:'off'},setup:w=>{table=accountTable(w);table.rows.push(accountRow('ipad-1','ကော်ဖီ သောက်မယ်'));}});
  try{
    await new Promise(r=>setTimeout(r,100));
    assert.deepEqual(table.calls,[]);
    assert.equal(app.w.localStorage.getItem(key),null);
    app.w.localStorage.removeItem(pref);
    app.w.__changeUser(null);
    await new Promise(r=>setTimeout(r,100));
    assert.deepEqual(table.calls,[]);
    assert.deepEqual(app.errors,[]);
  }finally{app.dom.window.close();}
});

test('Practice shows the work Japanese drill once the background sync brings the phrases',async()=>{
  let table,release;
  const gate=new Promise(r=>{release=r;});
  const sample='自然な形: 見本の言い方\n言い換え: 見本別 / 見本他\n例文: 見本の例文です。';
  const app=await mount({setup:w=>{
    const s=JSON.parse(w.localStorage.getItem('catalyst_settings'));s.targetLanguage='ja';w.localStorage.setItem('catalyst_settings',JSON.stringify(s));
    table=accountTable(w);table.rows.push(accountRow('jcorr-phr-0001','見本表現','ja',[note(sample,'2026-12-02T00:00:01Z')]));
    // hold the account read until Practice is open
    const from=w.__mockDb.from;w.__mockDb.from=t=>{const q=from(t);if(t!=='catalyst_notebook_entries')return q;const then=q.then;q.then=(ok,ko)=>gate.then(()=>then.call(q,ok,ko));return q;};
  }});
  try{
    app.w.location.hash='practice';await app.wait(()=>app.has('Five quick questions'));
    assert.ok(!app.has('Say it naturally'));
    release();
    await app.wait(()=>app.has('Say it naturally'));
    assert.deepEqual(app.errors,[]);
  }finally{app.dom.window.close();}
});
