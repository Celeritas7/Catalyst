// Phase 8B: js/catalyst-notebook-sync.js against the real sql/catalyst-notebook.sql
// in an isolated PostgreSQL (PGlite), through a minimal Supabase-style client that
// runs every query as the signed-in learner (RLS and grants apply). Made-up data only.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {PGlite}=require('@electric-sql/pglite');
require('../js/catalyst-notebook.js');
require('../js/catalyst-notebook-sync.js');
const nb=globalThis.CatalystNotebook,sync=globalThis.CatalystNotebookSync;
const root=path.resolve(__dirname,'..');
const me='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222';

// ---- minimal Supabase-style client over PGlite (only what the sync module uses) ----
function clientFor(db,uid,hooks={}){
  const run=async(text,params)=>{
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[uid]);
    await db.exec('set role authenticated');
    try{return {data:(await db.query(text,params)).rows,error:null};}
    catch(e){return {data:null,error:{code:e.code,message:e.message}};}
    finally{await db.exec('reset role');}
  };
  return {from(table){
    const t='public.'+table,where=[],params=[];let order='',range='',returning='';
    const eq=(b)=>(col,val)=>{params.push(val);where.push(`${col}=$${params.length}`);return b;};
    const w=()=>where.length?' where '+where.join(' and '):'';
    const thenable=(build,after)=>{const b={then:(ok,ko)=>(async()=>{const r=await run(...build());if(after)await after(r);return r;})().then(ok,ko)};return b;};
    return {
      select(cols){const b=thenable(()=>[`select ${cols} from ${t}${w()}${order}${range}`,params],hooks.afterSelect);
        b.eq=eq(b);b.order=c=>{order=` order by ${c}`;return b;};b.range=(a,z)=>{range=` limit ${z-a+1} offset ${a}`;return b;};return b;},
      insert(rows){const cols=[...new Set(rows.flatMap(Object.keys))];const p=[];
        const values=rows.map(r=>'('+cols.map(c=>{p.push(c==='corrections'?JSON.stringify(r[c]):r[c]??null);return `$${p.length}${c==='corrections'?'::jsonb':''}`;}).join(',')+')');
        return thenable(()=>[`insert into ${t}(${cols.join(',')}) values ${values.join(',')}`,p]);},
      update(obj){const b=thenable(()=>{const sets=Object.keys(obj).map(k=>{params.push(k==='corrections'?JSON.stringify(obj[k]):obj[k]);return `${k}=$${params.length}${k==='corrections'?'::jsonb':''}`;});
          return [`update ${t} set ${sets.join(',')}${w()}${returning}`,params];});
        b.eq=eq(b);b.select=c=>{returning=` returning ${c}`;return b;};return b;},
      delete(){const b=thenable(()=>[`delete from ${t}${w()}`,params]);b.eq=eq(b);return b;},
    };
  }};
}
const memory=()=>{const m=new Map();return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v))};};
const notebookOf=(storage,uid=me,lang='ja')=>nb.parse(storage.getItem(nb.key(uid,lang)));
const note=(text,createdAt)=>({text,createdAt,source:'user-entered'});
const at=n=>`2026-12-01T00:00:${String(n).padStart(2,'0')}Z`;
const phrase=(n,wrote,natural)=>({id:`jcorr-phr-${String(n).padStart(4,'0')}`,original:wrote,lesson:'',meaning:'',meaningLanguage:'en',createdAt:at(n),
  corrections:[note(`自然な形: ${natural}\n例文: ${natural}。`,at(n))]});
const seed=(storage,entries,uid=me,lang='ja')=>nb.commit(storage,uid,lang,d=>nb.merge(d,{entries}).data);
const rows=async(db,uid=me)=>(await db.query('select entry_id,corrections from public.catalyst_notebook_entries where user_id=$1 order by entry_id',[uid])).rows;

test('notebook sync with the account copy',async(t)=>{
  const db=new PGlite();
  const run=(storage,client=clientFor(db,me),opts={})=>sync.sync({client,storage,scope:me,userId:me,language:'ja',...opts});
  try{
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth; create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      grant usage on schema public,auth to anon,authenticated,service_role;
      grant execute on function auth.uid() to anon,authenticated,service_role;
      insert into auth.users values ('${me}'),('${other}');`);
    await db.exec(fs.readFileSync(path.join(root,'sql','catalyst-notebook.sql'),'utf8'));
    const desktop=memory(),ipad=memory();

    await t.test('first sync uploads the device notebook; a second sync changes nothing',async()=>{
      seed(desktop,[phrase(1,'見てください','ご確認ください'),phrase(2,'もう一回送ります','再送いたします'),
        {id:'jcorr-msg-0001',original:'〇〇さん\n図面、見ました。',lesson:'',meaning:'',meaningLanguage:'en',createdAt:at(1),corrections:[note('〇〇さん\n図面を拝見しました。',at(1))]}]);
      const first=await run(desktop);
      assert.deepEqual({...first,attempts:undefined},{downloaded:0,notesDownloaded:0,uploaded:3,notesUploaded:0,accountEntries:3,attempts:undefined});
      assert.equal((await rows(db)).length,3);
      const before=desktop.getItem(nb.key(me,'ja'));
      const again=await run(desktop);
      assert.equal(again.uploaded+again.downloaded+again.notesUploaded+again.notesDownloaded,0);
      assert.equal(desktop.getItem(nb.key(me,'ja')),before,'device notebook unchanged');
    });

    await t.test('a second device downloads the same entries, text unchanged',async()=>{
      const r=await run(ipad);
      assert.equal(r.downloaded,3);
      const a=notebookOf(desktop).entries,b=notebookOf(ipad).entries;
      const key=e=>JSON.stringify([e.id,e.original,e.createdAt,e.corrections]);
      assert.deepEqual(b.map(key).sort(),a.map(key).sort());
    });

    await t.test('a note added on one device reaches the other; originals stay as written',async()=>{
      nb.commit(ipad,me,'ja',d=>nb.correct(d,'jcorr-phr-0001','補足: 社外向け','2026-12-02T09:00:00Z'));
      assert.equal((await run(ipad)).notesUploaded,1);
      assert.equal((await run(desktop)).notesDownloaded,1);
      const e=notebookOf(desktop).entries.find(x=>x.id==='jcorr-phr-0001');
      assert.equal(e.original,'見てください');
      assert.deepEqual(e.corrections.map(c=>c.text),['自然な形: ご確認ください\n例文: ご確認ください。','補足: 社外向け']);
    });

    await t.test('the same sentence saved on both devices under different ids is stored once',async()=>{
      const same={...phrase(3,'分かりました','承知しました')};
      seed(desktop,[{...same,id:'desk-1'}]);seed(ipad,[{...same,id:'ipad-1'}]);
      await run(desktop);await run(ipad);await run(desktop);
      const ids=(await rows(db)).map(r=>r.entry_id);
      assert.ok(ids.includes('desk-1')&&!ids.includes('ipad-1'));
      assert.equal(notebookOf(ipad).entries.filter(e=>e.original==='分かりました').length,1);
    });

    await t.test('one id used for two different sentences: both are kept everywhere',async()=>{
      seed(desktop,[phrase(10,'手が空いているとき','お手すきの際に')]);
      seed(ipad,[{...phrase(11,'すぐ返します','早急にご返信いたします'),id:'jcorr-phr-0010'}]);
      await run(desktop);
      const r=await run(ipad);
      assert.equal(r.uploaded,1);
      assert.ok((await rows(db)).some(x=>x.entry_id==='jcorr-phr-0010-sync-1'));
      await run(desktop);
      const again=await run(ipad);
      assert.equal(again.uploaded+again.downloaded+again.notesUploaded+again.notesDownloaded,0,'stable after the clash');
      for(const s of [desktop,ipad]){
        const originals=notebookOf(s).entries.map(e=>e.original);
        assert.ok(originals.includes('手が空いているとき')&&originals.includes('すぐ返します'));
      }
      assert.equal(notebookOf(ipad).entries.find(e=>e.original==='すぐ返します').id,'jcorr-phr-0010','the device keeps its own id');
    });

    await t.test('another device writing during a sync: the stale write is refused and sync retries',async()=>{
      nb.commit(desktop,me,'ja',d=>nb.correct(d,'jcorr-phr-0002','補足: 件名にも','2026-12-03T00:00:00Z'));
      let once=true;
      const racing=clientFor(db,me,{afterSelect:async()=>{if(!once)return;once=false;
        await db.query(`update public.catalyst_notebook_entries set corrections=corrections||$1::jsonb where user_id=$2 and entry_id='jcorr-phr-0002'`,
          [JSON.stringify([note('iPadで追加','2026-12-03T00:00:01Z')]),me]);}});
      const r=await run(desktop,racing);
      assert.equal(r.attempts,2);
      const notes=(await rows(db)).find(x=>x.entry_id==='jcorr-phr-0002').corrections.map(c=>c.text);
      assert.ok(notes.includes('補足: 件名にも')&&notes.includes('iPadで追加'),'no note lost');
      assert.ok(notebookOf(desktop).entries.find(e=>e.id==='jcorr-phr-0002').corrections.some(c=>c.text==='iPadで追加'));
    });

    await t.test('guest notebooks are never uploaded; other accounts stay separate',async()=>{
      const guest=memory();seed(guest,[phrase(20,'ゲスト','ゲスト')],'guest');
      await assert.rejects(()=>sync.sync({client:clientFor(db,me),storage:guest,scope:'guest',userId:me,language:'ja'}),/Guest notebooks stay on this device/);
      await assert.rejects(()=>sync.sync({client:clientFor(db,me),storage:guest,scope:'guest',userId:null,language:'ja'}),/Sign in/);
      const theirs=memory();seed(theirs,[phrase(21,'他の人','他の人')],other);
      await sync.sync({client:clientFor(db,other),storage:theirs,scope:other,userId:other,language:'ja'});
      const mine=memory();await run(mine);
      assert.ok(!notebookOf(mine).entries.some(e=>e.original==='他の人'));
      assert.ok(!notebookOf(theirs).entries.some(e=>e.original==='見てください'));
    });

    await t.test('languages are separate; activity entries round-trip exactly',async()=>{
      const s=memory();
      const act={id:'my-act-1',original:'ရေ သောက်တယ်',lesson:'verb_final',meaning:'I drink water',meaningLanguage:'en',createdAt:at(30),activityId:'my-verb-final',corrections:[]};
      nb.commit(s,me,'my',d=>nb.merge(d,{entries:[act]}).data);
      await sync.sync({client:clientFor(db,me),storage:s,scope:me,userId:me,language:'my'});
      const fresh=memory();await sync.sync({client:clientFor(db,me),storage:fresh,scope:me,userId:me,language:'my'});
      assert.deepEqual(notebookOf(fresh,me,'my').entries,[act]);
      assert.ok(!notebookOf(fresh,me,'my').entries.some(e=>e.original==='見てください'));
    });

    await t.test('more than one page of entries',async()=>{
      const many=Array.from({length:1050},(_,i)=>({id:`bulk-${i}`,original:`例文 ${i}`,lesson:'',meaning:'',meaningLanguage:'en',
        createdAt:new Date(Date.UTC(2026,10,1)+i*1000).toISOString(),corrections:[]}));
      const big=memory();seed(big,many,me,'zh');
      assert.equal((await sync.sync({client:clientFor(db,me),storage:big,scope:me,userId:me,language:'zh'})).uploaded,1050);
      const fresh=memory();
      assert.equal((await sync.sync({client:clientFor(db,me),storage:fresh,scope:me,userId:me,language:'zh'})).downloaded,1050);
    });

    await t.test('an account row the device would reject is never merged',async()=>{
      await db.query(`insert into public.catalyst_notebook_entries(user_id,language,entry_id,original,meaning_language,created_at) values ($1,'mr','bad','x','en','soon')`,[me]);
      const s=memory();seed(s,[{...phrase(40,'x','x')}],me,'mr');
      const before=s.getItem(nb.key(me,'mr'));
      await assert.rejects(()=>sync.sync({client:clientFor(db,me),storage:s,scope:me,userId:me,language:'mr'}),/Invalid sentence record/);
      assert.equal(s.getItem(nb.key(me,'mr')),before);
      await db.query("delete from public.catalyst_notebook_entries where language='mr'");
    });

    await t.test('remove from account deletes only that language in this account; device notebooks untouched',async()=>{
      const before=desktop.getItem(nb.key(me,'ja'));
      await sync.removeFromAccount({client:clientFor(db,me),userId:me,language:'ja'});
      assert.equal((await db.query("select count(*)::int n from public.catalyst_notebook_entries where user_id=$1 and language='ja'",[me])).rows[0].n,0);
      assert.ok((await db.query("select count(*)::int n from public.catalyst_notebook_entries where user_id=$1 and language='my'",[me])).rows[0].n>0);
      assert.equal((await rows(db,other)).length,1);
      assert.equal(desktop.getItem(nb.key(me,'ja')),before);
      assert.equal((await run(desktop)).uploaded,notebookOf(desktop).entries.length,'a later sync uploads again');
    });
  }finally{await db.close();}
});

test('plan is pure and only adds',()=>{
  const e={id:'a',original:'x',lesson:'',meaning:'',meaningLanguage:'en',createdAt:at(1),corrections:[note('n1',at(1))]};
  const p=sync.plan({version:1,entries:[{...e,corrections:[note('n1',at(1)),note('n2',at(2))]}]},[e]);
  assert.deepEqual(p.inserts,[]);
  assert.deepEqual(p.updates,[{id:'a',corrections:[note('n1',at(1)),note('n2',at(2))],added:1}]);
  assert.deepEqual(sync.fromRow(sync.toRow(e,'ja')),e);
});
