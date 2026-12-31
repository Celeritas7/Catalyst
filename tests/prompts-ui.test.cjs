// My practice prompts on the Notebook tab, on the compiled release with mock account tables.
// No real account or network. Made-up data only.
const {test}=require('node:test'),assert=require('node:assert/strict');
const {mount}=require('./app-fixture.cjs');
const promptsKey='catalyst_prompts_v1:u1',pref='catalyst_notebook_sync_v1:u1';

function tables(w,{missing=false}={}){
  const rows=[],calls=[],clipboard=[];
  Object.defineProperty(w.navigator,'clipboard',{configurable:true,value:{writeText:async text=>{clipboard.push(text);}}});
  const from=w.__mockDb.from.bind(w.__mockDb);
  w.__mockDb.from=table=>{
    if(table==='catalyst_notebook_entries'){const q={select:()=>q,eq:()=>q,order:()=>q,range:()=>q,insert:()=>q,update:()=>q,then:(ok,ko)=>Promise.resolve({data:[],error:null}).then(ok,ko)};return q;}
    if(table!=='catalyst_practice_prompts')return from(table);
    let op='select',payload;
    const exec=()=>{
      calls.push(op);
      if(missing)return {data:null,error:{code:'PGRST205',message:'Could not find the table'}};
      if(op==='select')return {data:structuredClone(rows.filter(r=>r.user_id===w.__qa.user)),error:null};
      for(const r of payload){const i=rows.findIndex(x=>x.user_id===r.user_id&&x.prompt_id===r.prompt_id);
        if(i<0)rows.push(structuredClone(r));else if(Date.parse(r.updated_at)>Date.parse(rows[i].updated_at))rows[i]=structuredClone(r);}
      return {data:null,error:null};
    };
    const q={select(){return q;},order(){return q;},range(){return q;},upsert(r){op='upsert';payload=r;return q;},then(ok,ko){return Promise.resolve(exec()).then(ok,ko);}};
    return q;
  };
  return {rows,calls,clipboard};
}
const type=(app,label,value)=>{
  const el=[...app.w.document.querySelectorAll('label')].find(l=>l.textContent.startsWith(label)).querySelector('input,textarea');
  const proto=el.tagName==='TEXTAREA'?app.w.HTMLTextAreaElement.prototype:app.w.HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto,'value').set.call(el,value);el.dispatchEvent(new app.w.Event('input',{bubbles:true}));
};
const stored=app=>JSON.parse(app.w.localStorage.getItem(promptsKey)||'{"version":1,"prompts":[]}').prompts;
const body='Let\'s practise spoken Burmese.\nAsk me one short question at a time.';
async function addPrompt(app){
  app.click('Add a prompt');await app.wait(()=>app.has('New prompt'));
  type(app,'Title','Burmese conversation practice');
  type(app,'Where I am','Continue from stage 4.');
  type(app,'Prompt text',body);
  await app.wait(()=>!app.button('Save prompt').disabled);
  app.click('Save prompt');await app.wait(()=>app.has('Prompt saved.'));
}

test('add, copy, edit and remove a prompt; the account copy follows',async()=>{
  let t;
  const app=await mount({setup:w=>{t=tables(w);}});
  try{
    app.click('Notebook');await app.wait(()=>app.has('My practice prompts'));
    assert.ok(app.has('No prompts yet.'));
    await addPrompt(app);
    assert.ok(app.has('Burmese conversation practice')&&app.has('Where I am: Continue from stage 4.'));
    assert.deepEqual(stored(app).map(p=>[p.title,p.language,p.deleted]),[['Burmese conversation practice','my',false]]);
    await app.wait(()=>t.rows.length===1);
    assert.equal(t.rows[0].body,body);

    app.click('Copy');await app.wait(()=>t.clipboard.length===1);
    assert.equal(t.clipboard[0],body+'\n\nContinue from stage 4.');
    await app.wait(()=>app.has('Copied “Burmese conversation practice”.'));

    app.click('Edit');await app.wait(()=>app.has('Edit prompt'));
    type(app,'Where I am','Continue from stage 5.');
    app.click('Save changes');await app.wait(()=>app.has('Where I am: Continue from stage 5.'));
    await app.wait(()=>t.rows[0].progress==='Continue from stage 5.');

    app.click('Remove');await app.wait(()=>app.buttons('Keep it').length===1);
    app.click('Keep it');await app.wait(()=>app.buttons('Remove').length===1);
    assert.equal(stored(app).filter(p=>!p.deleted).length,1);
    app.click('Remove');await app.wait(()=>app.buttons('Yes, remove it').length===1);
    app.click('Yes, remove it');await app.wait(()=>app.has('No prompts yet.'));
    assert.equal(stored(app)[0].deleted,true);
    await app.wait(()=>t.rows[0].deleted===true&&t.rows[0].body==='');
    assert.deepEqual(app.errors,[]);
  }finally{app.dom.window.close();}
});

test('another device\'s prompt arrives; a prompt for another language is hidden',async()=>{
  let t;
  const app=await mount({setup:w=>{t=tables(w);
    t.rows.push({user_id:'u1',prompt_id:'from-ipad',title:'From the iPad',body:'Practise with me.',progress:'',language:'',created_at:'2026-12-31T00:00:00.000Z',updated_at:'2026-12-31T00:00:00.000Z',deleted:false},
      {user_id:'u1',prompt_id:'japanese-only',title:'Japanese only',body:'日本語で。',progress:'',language:'ja',created_at:'2026-12-31T00:00:00.000Z',updated_at:'2026-12-31T00:00:00.000Z',deleted:false});}});
  try{
    app.click('Notebook');await app.wait(()=>app.has('From the iPad'));
    assert.ok(app.has('All languages'));
    assert.ok(!app.has('Japanese only'),'Burmese is the learning language here');
    assert.equal(stored(app).length,2,'both are kept on the device');
    assert.deepEqual(app.errors,[]);
  }finally{app.dom.window.close();}
});

test('before the account table exists, prompts still save on the device',async()=>{
  let t;
  const app=await mount({setup:w=>{t=tables(w,{missing:true});}});
  try{
    app.click('Notebook');await app.wait(()=>app.has('My practice prompts'));
    await addPrompt(app);
    await app.wait(()=>app.has('Your account copy is not set up yet'));
    assert.equal(stored(app).length,1);
    assert.deepEqual(app.errors,[]);
  }finally{app.dom.window.close();}
});

test('with notebook sync off, or as a guest, prompts stay on the device',async()=>{
  let t;
  const app=await mount({storage:{[pref]:'off'},setup:w=>{t=tables(w);}});
  try{
    app.click('Notebook');await app.wait(()=>app.has('My practice prompts'));
    await addPrompt(app);
    assert.ok(app.has('Saved on this device.'));
    await new Promise(r=>setTimeout(r,50));
    assert.deepEqual(t.calls,[]);
    app.w.__changeUser(null);
    await app.wait(()=>app.has('No prompts yet.'),'the guest list is separate');
    await addPrompt(app);
    assert.equal(JSON.parse(app.w.localStorage.getItem('catalyst_prompts_v1:guest')).prompts.length,1);
    assert.deepEqual(t.calls,[]);
    assert.deepEqual(app.errors,[]);
  }finally{app.dom.window.close();}
});
