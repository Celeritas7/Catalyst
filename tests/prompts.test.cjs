// My practice prompts: js/catalyst-prompts.js (storage, edits, removal, merge), recovery files,
// and account sync against the real sql/catalyst-prompts.sql in an isolated PGlite database,
// as the signed-in learner (RLS, grants and the newer-only trigger apply). Made-up data only.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {PGlite}=require('@electric-sql/pglite');
require('../js/catalyst-prompts.js');
const P=globalThis.CatalystPrompts;
const root=path.resolve(__dirname,'..');
const me='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222';
const memory=()=>{const m=new Map();return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k),get length(){return m.size;},key:i=>[...m.keys()][i],m};};
const T0='2026-12-31T10:00:00.000Z',T1='2026-12-31T11:00:00.000Z',T2='2026-12-31T12:00:00.000Z';
const starter={title:'Japanese conversation practice',body:'Let\'s practise spoken Japanese.\nAsk me one short question at a time.',progress:'Continue from stage 4.',language:'ja'};

test('save, edit, remove, filter and copy',()=>{
  let d=P.save(P.empty(),starter,T0);
  const id=d.prompts[0].id;
  assert.match(id,/^[a-z0-9-]+$/);
  assert.deepEqual(P.visible(d,'ja').map(p=>p.title),['Japanese conversation practice']);
  assert.deepEqual(P.visible(d,'my'),[],'a Japanese-only prompt is hidden for Burmese');
  d=P.save(d,{title:'Any language',body:'Correct my sentences.',language:''},T0);
  assert.equal(P.visible(d,'my').length,1,'an all-languages prompt shows everywhere');
  const edited=P.save(d,{...starter,id,progress:'Continue from stage 5.'},T0);
  const e=edited.prompts.find(p=>p.id===id);
  assert.equal(e.progress,'Continue from stage 5.');
  assert.equal(e.createdAt,T0);
  assert.ok(Date.parse(e.updatedAt)>Date.parse(T0),'an edit at the same clock time still moves updatedAt forward');
  assert.equal(P.copyText(e),'Let\'s practise spoken Japanese.\nAsk me one short question at a time.\n\nContinue from stage 5.');
  assert.equal(P.copyText({...e,progress:''}),e.body);
  const removed=P.remove(edited,id,T1);
  assert.deepEqual(removed.prompts.find(p=>p.id===id),{...e,title:'',body:'',progress:'',updatedAt:T1,deleted:true});
  assert.equal(P.visible(removed,'ja').length,1);
  assert.throws(()=>P.save(removed,{title:' ',body:'x'},T1),/Invalid practice prompt/);
  assert.throws(()=>P.save(removed,{title:'x',body:'\u3000\n'},T1),/Invalid practice prompt/);
  assert.throws(()=>P.save(removed,{title:'t'.repeat(121),body:'x'},T1),/Invalid practice prompt/);
  assert.throws(()=>P.save(removed,{title:'x',body:'b'.repeat(10001)},T1),/Invalid practice prompt/);
  assert.throws(()=>P.save(removed,{id:'missing',title:'x',body:'y'},T1),/no longer exists/);
  // a removed prompt can be saved again under its id (for example from another device's newer copy)
  assert.equal(P.save(removed,{id,title:'Back',body:'Again'},T2).prompts.find(p=>p.id===id).deleted,false);
});

test('parse rejects anything unexpected; merge keeps the later copy',()=>{
  const d=P.save(P.empty(),starter,T0),p=d.prompts[0];
  assert.deepEqual(P.parse(JSON.stringify(d)),d);
  for(const bad of [{...p,extra:1},{...p,deleted:'no'},{...p,id:'Bad_ID'},{...p,updatedAt:'soon'},{...p,language:'Japanese'},{...p,deleted:true},(({title,...rest})=>rest)(p)])
    assert.throws(()=>P.parse({version:1,prompts:[bad]}),/Invalid practice prompt/);
  assert.throws(()=>P.parse({version:1,prompts:[p,p]}),/Duplicate/);
  assert.throws(()=>P.parse({version:2,prompts:[]}),/Unreadable/);
  const newer={...p,progress:'Stage 6',updatedAt:T2},older={...p,progress:'Stage 3',updatedAt:'2026-12-30T00:00:00.000Z'};
  assert.equal(P.merge(d,{version:1,prompts:[newer]}).data.prompts[0].progress,'Stage 6');
  assert.equal(P.merge(d,{version:1,prompts:[older]}).data.prompts[0].progress,'Continue from stage 4.');
  assert.equal(P.merge(d,{version:1,prompts:[older]}).taken,0);
});

test('recovery files carry prompts and restore the later copy of each',()=>{
  const context={TextEncoder,Date,crypto};vm.createContext(context);
  for(const file of ['preferences','review','notebook','drill','activity-progress','prompts','safety'])vm.runInContext(fs.readFileSync(path.join(root,'js','catalyst-'+file+'.js'),'utf8'),context);
  const S=context.CatalystSafety,LP=context.CatalystPrompts;
  const device=memory();
  const d=LP.save(LP.empty(),starter,T0);device.setItem(LP.key('one'),JSON.stringify(d));
  const file=JSON.stringify(S.exportRecovery(device,'one'));
  const rec=JSON.parse(file).records.find(r=>r.type==='prompts');
  assert.deepEqual({owner:rec.owner,language:rec.language},{owner:'current',language:undefined});
  // restore on a device that has an older edit of the same prompt and one of its own
  const target=memory();
  const own=LP.save(LP.empty(),{title:'Burmese',body:'Practise Burmese with me.',language:'my'},T0);
  const olderCopy={...d.prompts[0],progress:'Stage 2',updatedAt:'2026-12-30T00:00:00.000Z'};
  target.setItem(LP.key('one'),JSON.stringify({version:1,prompts:[...own.prompts,olderCopy]}));
  const plan=S.planRecovery(target,'one',S.parseRecovery(file,'one'));
  assert.equal(plan.summary.prompts,2);
  S.commitRecovery(target,plan);
  const after=LP.parse(target.getItem(LP.key('one')));
  assert.equal(after.prompts.length,2);
  assert.equal(after.prompts.find(p=>p.id===d.prompts[0].id).progress,'Continue from stage 4.');
  // a prompts record must not carry a language, and another account's file is refused
  const tampered=JSON.parse(file);tampered.records.find(r=>r.type==='prompts').language='ja';
  assert.throws(()=>S.parseRecovery(JSON.stringify(tampered),'one'),/Invalid recovery owner or language/);
  assert.throws(()=>S.parseRecovery(file,'two'),/same account/);
});

// ---- minimal Supabase-style client over PGlite (select/range/order and upsert) ----
function clientFor(db,uid){
  const run=async(text,params)=>{
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[uid]);await db.exec('set role authenticated');
    try{return {data:(await db.query(text,params)).rows,error:null};}catch(e){return {data:null,error:{code:e.code,message:e.message}};}finally{await db.exec('reset role');}
  };
  return {from(table){
    const t='public.'+table;let order='',range='';
    return {
      select(cols){const b={order:c=>{order=` order by ${c}`;return b;},range:(a,z)=>{range=` limit ${z-a+1} offset ${a}`;return b;},
        then:(ok,ko)=>run(`select ${cols} from ${t}${order}${range}`,[]).then(ok,ko)};return b;},
      upsert(rows,{onConflict}){const cols=Object.keys(rows[0]),p=[];
        const values=rows.map(r=>'('+cols.map(c=>{p.push(r[c]);return '$'+p.length;}).join(',')+')').join(',');
        return run(`insert into ${t}(${cols.join(',')}) values ${values} on conflict (${onConflict}) do update set ${cols.map(c=>`${c}=excluded.${c}`).join(',')}`,p);},
    };
  }};
}

test('account sync: two devices, edits, removal, newer-only, own rows only',async(t)=>{
  const db=new PGlite();
  const sync=(storage,uid=me)=>P.sync({client:clientFor(db,uid),storage,scope:uid,userId:uid});
  try{
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth; create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      grant usage on schema public,auth to anon,authenticated,service_role;
      grant execute on function auth.uid() to anon,authenticated,service_role;
      insert into auth.users values ('${me}'),('${other}');`);

    await t.test('before the table exists, sync reports it and keeps the device copy',async()=>{
      const s=memory();P.commit(s,me,d=>P.save(d,starter,T0));const before=s.getItem(P.key(me));
      assert.deepEqual(await sync(s),{setup:false,downloaded:0,uploaded:0});
      assert.equal(s.getItem(P.key(me)),before);
    });

    const sql=fs.readFileSync(path.join(root,'sql','catalyst-prompts.sql'),'utf8');
    await db.exec(sql);await db.exec(sql);
    const verify=await db.exec(fs.readFileSync(path.join(root,'sql','catalyst-prompts-verify.sql'),'utf8'));
    for(const r of verify[0].rows)assert.equal(r.ok,true,r.check);

    const desktop=memory(),ipad=memory();
    await t.test('a prompt saved on one device reaches the other; a second sync changes nothing',async()=>{
      P.commit(desktop,me,d=>P.save(d,starter,T0));
      assert.equal((await sync(desktop)).uploaded,1);
      assert.equal((await sync(ipad)).downloaded,1);
      assert.deepEqual(P.parse(ipad.getItem(P.key(me))),P.parse(desktop.getItem(P.key(me))));
      const again=await sync(desktop);assert.equal(again.uploaded+again.downloaded,0);
    });

    await t.test('an edit and a removal reach the other device',async()=>{
      const id=P.parse(ipad.getItem(P.key(me))).prompts[0].id;
      P.commit(ipad,me,d=>P.save(d,{...starter,id,progress:'Continue from stage 5.'},T1));
      await sync(ipad);await sync(desktop);
      assert.equal(P.visible(P.parse(desktop.getItem(P.key(me))),'ja')[0].progress,'Continue from stage 5.');
      P.commit(desktop,me,d=>P.remove(d,id,T2));
      await sync(desktop);await sync(ipad);
      assert.deepEqual(P.visible(P.parse(ipad.getItem(P.key(me))),'ja'),[]);
    });

    await t.test('an older copy never overwrites a newer one in the account',async()=>{
      const id=P.parse(ipad.getItem(P.key(me))).prompts[0].id;
      const stale={...starter,id,title:'Stale',body:'Old text',progress:'',deleted:false,createdAt:T0,updatedAt:T0};
      const r=await clientFor(db,me).from(P.TABLE).upsert([P.toRow({...stale,language:'ja'},me)],{onConflict:'user_id,prompt_id'});
      assert.equal(r.error,null);
      const row=(await db.query('select deleted,title from public.catalyst_practice_prompts where prompt_id=$1',[id])).rows[0];
      assert.deepEqual(row,{deleted:true,title:''});
    });

    await t.test('other accounts and visitors cannot see or change the prompts',async()=>{
      const theirs=memory();
      assert.equal((await sync(theirs,other)).downloaded,0);
      assert.deepEqual(P.parse(theirs.getItem(P.key(other))).prompts,[]);
      const forged=await clientFor(db,other).from(P.TABLE).upsert([P.toRow({id:'x',title:'t',body:'b',progress:'',language:'',createdAt:T0,updatedAt:T0,deleted:false},me)],{onConflict:'user_id,prompt_id'});
      assert.match(forged.error.message,/row-level security/);
      await db.exec('set role anon');
      await assert.rejects(()=>db.query('select * from public.catalyst_practice_prompts'),/permission denied/);
      await db.exec('reset role');
      await db.query("select set_config('request.jwt.claim.sub',$1,false)",[me]);await db.exec('set role authenticated');
      await assert.rejects(()=>db.query('delete from public.catalyst_practice_prompts'),/permission denied/);
      await db.exec('reset role');
    });

    await t.test('guests are refused',async()=>{
      await assert.rejects(()=>P.sync({client:clientFor(db,me),storage:memory(),scope:'guest',userId:me}),/Guest prompts stay on this device/);
    });
  }finally{await db.close();}
});
